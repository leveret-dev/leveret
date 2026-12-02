# Merged candidate list: pfBlockerNG/pfBlockerNG#3517 (head 8ce115ea), Python part

Nothing here is judged or dropped; the probe stage does that. Order: what is lost if the finding is real and
ignored, then reach, then number of independent lenses.

Paths: `P/` = `src/usr/local/pkg/pfblockerng/dns_proxy/`, `T/` = `tests/dns_proxy/`,
`inc` = `src/usr/local/pkg/pfblockerng/pfblockerng.inc`, `module` = `src/usr/local/pkg/pfblockerng/pfb_unbound.py`,
`proxy` = `P/pfb_dns_proxy.py`.

Lens ids: `cvc` claims-vs-code, `cln` cleanup, `con` concurrency, `ext` external-contracts, `fp` failure-paths,
`ii` internal-interactions, `ll` local-logic, `pr` project-rules, `res` resources, `sec` security,
`sib` sibling-parity, `st` state-consistency, `th` test-honesty, `ts` test-soundness, `ui` ui-behaviour.
`lens:Cn` is that lens's numbered candidate. `lens:§x` is an unnumbered note from the lens's "outside my lens"
section (or, for `th:§2`, its "gaps with no defect I can name" list); these are not in the raw count.
A candidate that carries two findings with different fixes is listed under both entries and marked `(part)`.

Groups: M1-M91 product behaviour and claims; M92-M125 test gaps and gates; M126-M150 test soundness;
M151-M156 project rules; M157-M170 cleanup.

---

## Product behaviour and claims

### M1. One shared UDP in-flight cap (512) with 5 s holds: about 103 unanswered queries/s drop everyone's UDP DNS
- Where: `proxy:89`, `:565-573`, `:613-629`.
- Scenario / consequence: one host (or spoofed sources) sends about 103 q/s that Unbound does not answer within
  `--timeout` (dead zone, ACL `deny`, rate limit, slow or dead forwarder; stub retransmits take further slots, no
  dedup). All 512 slots stay full; every other client's UDP query is dropped silently, one log line per flood. Also
  reached with no malice when the forwarder stalls. Unbound alone absorbs this (request list, jostle).
- Reach: hostile; supported/default when Unbound is slow. Confidence: likely (three lenses).
- Lenses: `ext:4`, `res:C2`, `sec:C1`; also described in `fp:C4`, `cvc:C9`, `sib:4` (primary entries M7, M5).
- Settle: point the proxy at a silent upstream, send 110 q/s (or 600 queries for a black-holed zone) from one
  address, then query from another.

### M2. A plain-TCP client that never reads is "dropped" with `writer.close()`; the descriptor and buffer stay, outside the cap
- Where: `proxy:545-552` (also `:513`, `:491`); docstring `:48-50`.
- Scenario / consequence: client with a tiny receive window pipelines queries (a listed name needs no Unbound) and
  never reads. `drain()` times out after 30 s, `finally` closes the writer and frees the slot, but
  `_SelectorTransport.close()` with a non-empty buffer only stops reading. Each such connection keeps one fd plus
  64 KiB+ and no longer counts against `MAX_TCP_CLIENTS`. Repeated until EMFILE: accepts stall, every UDP forward
  fails, DNS down for the LAN. DoT differs: `SSLProtocol` aborts after `ssl_shutdown_timeout` (30 s), so live DoT
  sockets exceed 128 only by those in shutdown (`res:C14`). "A client that never reads is dropped" and "at most
  128 connections" do not hold.
- Reach: hostile (`res:C14` part: latent). Confidence: sure for the asyncio mechanism (probed by `sib:1` on 3.13;
  read in CPython 3.13 `selector_events.py:857-865` by `res:C1`), likely end to end.
- Lenses: `res:C1`, `sib:1`, `res:C14`.
- Settle: connect, shrink SO_RCVBUF, pipeline, count the proxy's descriptors after the timeout. Fix direction
  named by both: `transport.abort()`. Test gap: M101.

### M3. A listen address that cannot be bound at start is skipped for the life of the process; nothing retries
- Where: `proxy:230-239`, `:729-733`; `inc:3977-4012`, `:4131-4144` (`pfb_dns_proxy_ensure_running`).
- Scenario / consequence: boot, `daemon -r` relaunch or interface flap before an address is usable (DHCP/PPPoE,
  tracked/SLAAC IPv6, tentative IPv6 with EADDRNOTAVAIL, CARP/alias VIP, VPN); or the old Unbound still holds
  LAN:53 (EADDRINUSE, `st:C1` scenario B). Loopback binds, so the proxy stays up; `ensure_running` restarts only
  when the rc script text changed, and it does not. Clients using that address get no DNS (Unbound is on loopback)
  until a manual restart. The PR's known limit covers a changed address, not a late one.
- Reach: supported. Confidence: likely (`fp:C17` suspicion).
- Lenses: `con:C2`, `ext:2`, `fp:C17`, `st:C1`, `sib:§3a`.
- Settle: start the proxy with one `--listen` address absent, add the address, run a quiet apply; read whether
  every pfSense path that brings an address up restarts the proxy.

### M4. A DoT setup failure that is not `DotConfigError` kills the proxy before any bind: all DNS down in a 5 s relaunch loop
- Where: `P/pfsense_dot.py:45-47`, `:97-114`; `proxy:696-704`, `:765-771`; claims at `proxy:44-46` and PR "A DoT
  configuration error keeps the plain listeners up".
- Scenario / consequence: (a) `/tmp` full, read-only, missing or out of inodes when started with `--dot`:
  `TemporaryDirectory()`, `os.open`, `os.fdopen`, `handle.write` and the directory cleanup sit outside the `try`
  that converts `OSError`. (b) `<crt>`/`<prv>` holds one non-ASCII character: `base64.b64decode(str,
  validate=True)` raises plain `ValueError`, not `binascii.Error` (`cvc:C3`, confirmed with a one-line call).
  `_dot_setup` catches `DotConfigError` only, `main` catches `DropError`/`ListenError` only: traceback,
  `daemon -r -R 5` relaunch, LAN DNS down although only DoT failed.
- Reach: supported (`fp:C1`, `ui:13`) / latent (`cvc:C3`, `cvc:C4`, `ext:5`). Confidence: sure (`cvc:C3`, `ext:5`,
  `fp:C1`), likely (`cvc:C4`), suspicion (`ui:13`).
- Lenses: `cvc:C3`, `cvc:C4`, `ext:5`, `fp:C1`, `ui:13`.
- Settle: run `server_context()` with `TMPDIR` on a read-only directory; no test covers a non-`DotConfigError`
  failure.

### M5. One log line (or one traceback) per failed query, unbounded, into a log the PR says is never rotated
- Where: `proxy:350`, `:362`, `:378`, `:468`; `P/unbound_shim.py:78-80`, `:355`, `:367`; `inc:3566`, `:4061`.
- Scenario / consequence: Unbound down, restarting (ECONNREFUSED ends the wait at once, so the rate is the client
  query rate), stalled, or dropping a client by ACL: every query logs `no reply from Unbound for NAME TYPE`; any
  module or parse exception logs a full traceback per query; `query task failed` likewise. About 700,000 lines an
  hour at 200 q/s (`con:C4`), roughly 0.9 GB a day from timeouts alone (`res:C4`). `/var/log` is often a RAM disk;
  a full `/var` breaks the module's logs, sqlite files and other services. An unauthenticated sender can drive it
  with names it chose (about 1 KiB each escaped). Each line is a synchronous flushed write on the loop. Overload
  and malformed-report lines are deliberately once per burst; these are not. Comment at `:621` says "the caller
  says so once".
- Reach: default (`fp:C3`), supported, hostile. Confidence: sure for the mechanism (`con:C4`, `fp:C3`), likely
  (`res:C4`, `sec:C3`, `sib:4`, `ui:12`), suspicion (`ll:C18`; and the traceback path in `sec:C3`: no query found
  that makes the shipped module raise).
- Lenses: `con:C4`, `fp:C3`, `res:C4`, `sec:C3`, `sib:4`, `ll:C18`, `ui:12`; also in `cvc:C9`.
- Settle: upstream that drops, 1000 queries, count log lines; query from an `access-control ... deny` address and
  watch the log size.

### M6. The 128 TCP/DoT slots are one global count with renewable 10 s / 30 s holds: one host shuts out all TCP and DoT
- Where: `proxy:90`, `:523-525`, `:536-546`.
- Scenario / consequence: one host opens 128 connections and sends two bytes or one query every 29 s (the idle
  timer applies per `readexactly`, up to 60 s per query, renewable for ever, including packets `resolve()` drops),
  or reopens 128 DoT connections every 10 s without a ClientHello. Every other TCP and DoT client is closed at
  accept; DoT-only clients lose DNS, UDP clients lose the TC fallback. Plain TCP and DoT share the 128. One log
  line. Unbound has per-address TCP limits; nothing equivalent here.
- Reach: hostile (also one misbehaving LAN device). Confidence: sure by reading.
- Lenses: `con:C9`, `res:C3`, `sec:C2`, `cvc:§3a`.
- Settle: the cap check is correct; what is missing is a per-party share. Reproduce with 128 trickling connections.

### M7. Silence that Unbound intends (ACL `deny`, `ip-ratelimit`) becomes a SERVFAIL from the proxy after 5 s
- Where: `proxy:347-352`, `:359-363`, `:380-382`, `:613-629`; PR "Known limits".
- Scenario / consequence: a denied or rate-limited address (or a spoofed victim) sends a query. The proxy waits the
  timeout, logs a warning (M5), holds a slot (M1) and answers SERVFAIL: the resolver becomes visible to scanners, a
  spoofed source gets a reply (reflection about 1:1), and the `deny` contract changes. The known limits name only
  the `refuse`/block-answer case; this is not disclosed. No test uses `deny` (`T/test_integration_unbound.py:83-85`
  uses `refuse`).
- Reach: supported / hostile. Confidence: likely (`sec:C4`, `fp:C4`, `cvc:C9`), suspicion (`res:C18`). That Unbound
  sends nothing for `deny` rests on memory in `sec:C4`.
- Lenses: `sec:C4`, `fp:C4`, `res:C18`, `cvc:C9`; second half of `ext:4`; `sib:4` (outside-lens remark).
- Settle: Unbound with `access-control: <net> deny` and a query from that net through the proxy.

### M8. While Unbound is down or restarting, every forwarded query gets an immediate SERVFAIL instead of silence
- Where: `proxy:608-610` (`_ReplyCatcher.error_received`), `:621-627`, `:655-659` (refused TCP connect is not
  "reused"), `:349-351`, `:361-363`.
- Scenario / consequence: pfSense restarts Unbound on interface events, DHCP registration, Resolver save and
  pfBlockerNG applies (1-3 s or longer). The connected UDP socket reports ECONNREFUSED at once and the proxy answers
  SERVFAIL without waiting or retrying, over UDP, TCP and DoT. Before the PR the query was lost and the stub
  retransmitted after the restart; now clients get a definite failure that stubs and applications act on and may
  cache, many times a day on some boxes.
- Reach: default (proxy mode). Confidence: likely.
- Lenses: `con:C3`, `ext:3`.
- Settle: `service unbound restart` under query load, compare client results with the proxy on and off. Related
  test gap: M100.

### M9. "Proxy running" is the `daemon -p` child pidfile, valid before the proxy serves and during a crash loop
- Where: `inc:12226-12228` (`isvalidpid`), `inc:4061`, `:4115-4124` (`pfb_dns_proxy_await_running`), `:13078-13089`;
  `pfblockerng.xml:52`; `proxy:723-758` (no readiness signal; `on_ready` unused in production).
- Scenario / consequence: the pidfile is written at fork (the child is `pfb_python.sh`, which `exec`s Python),
  before bind, drop and module boot (seconds to minutes with large lists). A proxy that fails at boot or binds
  nothing is relaunched every 5 s and has a live pid most of the time. The apply sees the pidfile after 100 ms and
  judges convergence, module wiring and liveness as good; Status > Services and the widget show running; zero-
  downtime swap and ADR-61 retry decisions use that reading, while LAN DNS is down.
- Reach: default (`con:C12`, `ii:C12`) / supported (`st:C2`, `ui:1`). Confidence: likely (`ii:C12`, `st:C2`, `ui:1`),
  suspicion (`con:C12`). The consumer is PHP (outside the scoped files); the Python start-up order causes it.
- Lenses: `con:C12`, `ii:C12`, `st:C2`, `ui:1`.
- Settle: read what `daemon(8)` on the shipped FreeBSD does with `-p` on child exit; break `pfb_unbound.ini`,
  apply, watch `isvalidpid('/var/run/pfb_dns_proxy.pid')` over 30 s; read the convergence ledger code after
  `inc:13542`; time a boot with a large feed set.

### M10. A startup failure that cannot heal relaunches every 5 s for ever
- Where: `proxy:765-771`; `inc:4061` (`daemon -r -R 5`, no restart limit).
- Scenario / consequence: Unbound still holds port 53 on every address because the Resolver move did not take
  effect, or `pfb_unbound.py` fails to boot, or M4, or a bad `--port` (M62). About 17,000 starts a day, each
  writing a line per address plus the error into the unrotated log, each one that reaches `boot()` loading the
  whole DNSBL again. In the port-in-use case DNS keeps working through Unbound unfiltered and the only signal is
  that log.
- Reach: supported. Confidence: likely.
- Lenses: `fp:C8`.
- Settle: whether the PHP side stops the service after repeated failure (not found; PHP not read in full).

### M11. A failed module boot is a third, uncaught way out; "exits 1 only when no address binds UDP+TCP" is false
- Where: `proxy:38-39`, `:736`, `:765-771`; PR "the proxy exits only when no plain address binds";
  `P/../pfblockerng.sh:424-428`; `inc:10003`, `:21965`.
- Scenario / consequence: `/var/unbound/pfb_unbound.py` absent or `init_standard()` false while the moved-Resolver
  snapshot is still set (for example after `dnsbl_cache teardown` on a DNSBL disable whose restore was abandoned,
  then a proxy restart or reboot). `main` catches nothing from `boot()`: traceback, status 1, relaunch loop (M10)
  with the Resolver on loopback 5354: no LAN DNS. The universal in docstring and PR is false in any case.
- Reach: supported. Confidence: suspicion.
- Lenses: `cvc:C5`.
- Settle: read when `inc:10003` and `:21965` run relative to `pfb_dns_proxy_saved()`.

### M12. The module now decides before Unbound's local zones: host overrides and local names can be sinkholed
- Where: `proxy:353-360` (`operate(NEW)` on every query); `module:7513-7670` (only `in-addr.arpa` skipped, `:7532`).
- Scenario / consequence: inside Unbound, local-data (host overrides, DHCP/static registrations, private reverse
  zones) is answered before the module chain. In the proxy every name passes DNSBL, TLD Allow, regex, noAAAA and
  SafeSearch first. TLD Allow with a list lacking the local TLD (`home.arpa`, `lan`, `localdomain`), a host
  override for a name a feed or regex lists, or an `ip6.arpa` PTR: the local name is answered with the sinkhole
  address or NXDOMAIN. With the proxy off the same configuration resolves it. Known limits name only the ACL
  ordering.
- Reach: supported (`ii:C1`) / default (`ll:C17`). Confidence: likely. "Local data before the python module" rests
  on memory in both.
- Lenses: `ii:C1`, `ll:C17`.
- Settle: check Unbound's `worker.c` ordering; proxy on, TLD Allow without the local TLD, query a host override.

### M13. The proxy admits 128 TCP/DoT clients, each with its own upstream TCP connection; Unbound accepts 10 per thread
- Where: `proxy:90`, `:523`, `:632-659`; pfSense `unbound.inc` 2.7.2 lines 379, 508 (`incoming-num-tcp: 10`, read).
- Scenario / consequence: more than 10 clients per Unbound thread hold a TCP or DoT connection that sent a
  non-blocked query (Android Private DNS keeps connections open; idle ones are kept 30 s). The next client's
  upstream connection is completed by the kernel but never accepted; it waits 5 s and gets SERVFAIL for every
  forwarded query. The proxy logs only "no reply from Unbound". The PR's marked clause does not raise the limit.
- Reach: supported. Confidence: likely.
- Lenses: `ext:1`.
- Settle: 12 concurrent DoT clients against a pfSense box with default settings.

### M14. `--no-module` ("pfB-DNS on, DNSBL off") has no production caller; the PR closes an issue whose amended text it does not deliver
- Where: `proxy:18`, `:25-28`, `:300`, `:323`, `:347-352`, `:687`, `:736`, `:745`, `:761`; `T/test_no_module.py`
  (317 lines), `T/test_integration_unbound.py:383-445`; `inc:4040-4061`, `:9873-9875`;
  `src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:2873`; PR body "Fixes #3515"; `pfb-issues.md:16-27`, `:86-87`.
- Scenario / consequence: the issue as amended on 2026-10-18 fixes three modes, a pfB-DNS tab and a toggle
  independent of DNSBL. The rc generator never passes `--no-module` (grep over `src/`, `scripts/`, `tests/smoke/`
  finds it only in `dns_proxy/`); the checkbox is still on the DNSBL page; the PR body describes the older design
  and never mentions the flag. The mode does not exist in the product, the issue's two verification bullets for it
  cannot pass, and about 400 lines (option, `module is None` branch, guards, 12 tests + 3 integration tests) are
  reachable only by tests. In that mode the upstream reply is relayed unparsed (`:348-352`; over UDP even a 2-byte
  datagram matching the id, `:605`), where module mode answers SERVFAIL for bytes that are not DNS (`sib:12`); the
  difference is stated nowhere.
- Reach: default (`cvc:C1`), supported (`cln:O1`), latent (`sib:12`), n/a (`cln:C1`). Confidence: sure
  (`cvc:C1`, `sib:12`; `cln:C1` sure unused, likely intent), likely (`cln:O1`).
- Lenses: `cvc:C1`, `cln:C1`, `cln:O1`, `sib:12`.
- Settle: which text is current (issue amendment or PR body); read `pfb_dns_proxy_resolver()` and the DNSBL-off
  path. Then either wire the mode or remove it.

### M15. `_unmapped()` turns `::ffff:127.0.0.1` into `127.0.0.1`, which the module treats as the firewall itself
- Where: `proxy:163-167`, `:530`, `:543`, `:578`, `:582`; `module:7479-7487`, `:3497`, `:3520`, `:1469-1484`.
- Scenario / consequence: a packet with an IPv4-mapped source (loopback, or an address on the Group Policy bypass
  list) reaches an IPv6 listener. With the legacy DNS-TXT control channel on, its `python_control.*` TXT queries are
  honoured (disable DNSBL, add a bypass); its queries are left out of the counters; a mapped bypass address skips
  DNSBL; Unbound applies the IPv4 ACL. Inside Unbound the module compared the literal string.
- Reach: hostile. Confidence: suspicion (the lens believes FreeBSD's `ip6_input` drops mapped sources from the
  wire, which would close it on pfSense; from memory).
- Lenses: `sec:C7`.
- Settle: check the kernel, or send such a packet on a test box.

### M16. The proxy trusts whatever listens on unprivileged `127.0.0.1:5353`
- Where: `proxy:613-629`, `:642-654`; `inc:4035`, `:4061`.
- Scenario / consequence: while Unbound is stopped, restarting or failed, a local process running as any
  package's unprivileged user binds the port. It receives every LAN client's queries with the real client address
  (PROXYv2) and its answers are relayed as the resolver's. Before the PR the Resolver sat on port 53 (root only).
  Replies are matched on the 16-bit id (UDP) or on order (TCP, M71).
- Reach: latent / hostile (local, non-root). Confidence: suspicion.
- Lenses: `sec:C6`.
- Settle: whether FreeBSD lets a second uid bind the port during the gap; which local users exist on the appliance.

### M17. Unbound's PROXYv2 listener is put on port 5353, the mDNS port
- Where: `inc:4035` and the PR's fixed ports 5353/5354.
- Scenario / consequence: a box running Avahi or another mDNS responder/repeater: Unbound may fail to bind (LAN DNS
  down behind a healthy-looking proxy answering SERVFAIL), or loopback mDNS traffic reaches a listener that expects
  a PROXYv2 header.
- Reach: supported (mDNS package installed). Confidence: suspicion; outside lens. Not probed.
- Lenses: `sec:C14`.
- Settle: install Avahi on a test box, enable the proxy.

### M18. Without `--user` (the default) the proxy keeps root and imports the module from `unbound`-owned `/var/unbound`
- Where: `proxy:19`, `:686`, `:723`, `:734-736`; `P/unbound_shim.py:448-456`.
- Scenario / consequence: a hand start, a test or a future launcher change omits `--user`: anything able to write
  `/var/unbound` as `unbound` runs code as root. `--module-dir` also goes first on `sys.path` and becomes the cwd,
  so every later lazy stdlib import resolves from there first (same uid with `--user`, so no escalation then).
- Reach: latent (the shipped launcher passes `--user unbound`, `inc:4061`). Confidence: sure by reading.
- Lenses: `sec:C13`.
- Settle: design decision: refuse to boot the module as root by default.

### M19. Module `deinit` can outlast the rc script's 5 s KILL: queued counter and log writes are lost on restart
- Where: `proxy:130-135`, `:759-762`; `module:3948-4031` (`deinit`), `:1022-1029` (`_ReloadKqueueWaiter.wait`),
  `:550` (`RELOAD_POLL_INTERVAL = 2.0`); `inc:4085-4092` (TERM at 0 s, KILL at 5 s), `:13538-13542`.
- Scenario / consequence: `deinit` stops three watcher threads one after another (`join(timeout=5)` each), then
  the DB worker flush (blocking `put(("stop",))` on a bounded queue) and the log listener: five joins. On FreeBSD
  each watcher sleeps in `kqueue.control(None, 1, 2.0)`, which the stop `Event` does not wake, so a routine stop
  costs about 4-6 s (`con:C1` scenario A); a rebuild in progress or a busy/full DB queue runs the join out
  (worst case 25 s plus an unbounded `put`). KILL lands before the flush: counter deltas and queued log rows are
  lost, syslog gets "DNS proxy ignored TERM for 5 s, sending KILL", the observer socket file is left, and the loop
  serves nothing during `deinit`. Every pfBlockerNG Unbound-restart path restarts the proxy. Tests miss it: Linux
  has no kqueue, the watchers use `Event.wait`.
- Reach: supported (Python control on) / default (mid-build) per `con:C1`; latent (`ii:C7`); supported (`res:C12`).
  Confidence: likely (`con:C1`), suspicion (`ii:C7`, `res:C12`).
- Lenses: `con:C1`, `ii:C7`, `res:C12`; noted as unchecked in `fp`.
- Settle: time TERM-to-exit on pfSense with Python control enabled, and a stop under write load.

### M20. The UDP in-flight cap is checked before the module decides, so a stalled Unbound drops queries the module could answer alone
- Where: `proxy:565-573`, `:89`.
- Scenario / consequence: forwarders unreachable, Unbound up but silent for 5 s; a little over 100 uncached q/s
  fills the 512 slots. Blocked names, which need no upstream, are dropped at the same gate; clients that would
  have got an instant block answer wait and retry. Inside Unbound, cache hits and module answers are still served
  in that state.
- Reach: supported. Confidence: likely.
- Lenses: `con:C6`.
- Settle: silent upstream at >103 q/s, then query a listed name.

### M21. A timeout on a reused upstream TCP connection is retried: double wait and a duplicate query, contrary to the comment
- Where: `proxy:642-659` (comment at `:657`); docstring `:15`.
- Scenario / consequence: second or later query on a TCP/DoT client connection (Android Private DNS, stubs keep
  connections); Unbound takes longer than `--timeout`. `reused` is true and `except (OSError, IncompleteReadError,
  TimeoutError)` does not tell a closed connection from a slow one: close, reconnect, resend, wait again. The
  client waits 10 s or more (up to 5 s + connect 5 s + length 5 s + body 5 s), the slot is held twice as long, the
  whole connection stalls (M46), and Unbound receives and logs the query twice at the moment it is slow. The UDP
  sibling never retries. Comment: "a connection Unbound closed while idle gets one fresh try, nothing else does".
- Reach: default (`cvc:C2`, `ll:C2`, `sib:3`) / supported (`con:C7`, `fp:C5`, `st:C13`). Confidence: sure by reading
  (five lenses), likely (`st:C13`).
- Lenses: `cvc:C2`, `con:C7`, `fp:C5`, `ll:C2`, `sib:3`, `st:C13`.
- Settle: fake upstream that answers the first query and stalls on the second; count connections and time. No test
  covers it (`T/test_hostile.py:279` covers only closed-while-idle); test gaps M99, M100.

### M22. `--timeout` does not bound the wait it documents
- Where: `proxy:15`, `:643-659`, `:384-404`; `:652` (`writer.drain()` with no timeout).
- Scenario / consequence: TCP: a silent reused connection costs write + 5 s, then a fresh attempt costs connect
  (5 s) + length (5 s) + body (5 s); the SafeSearch chase runs a second forward. Worst case about 20 s per TCP
  query, 40 s with a chase, unbounded if the drain stalls; UDP with a chase 10 s. The client slot (M1, M6) is held
  that long. `--timeout` means different times per transport and per position in the connection (`sib:3`).
- Reach: supported. Confidence: sure (read).
- Lenses: `res:C9`; per-stage timeouts and the untimed drain also in `sib:3`, `fp:C5`.
- Settle: recompute with a stalling fake upstream per stage.

### M23. 5 s of silence from Unbound is a SERVFAIL before the module's MODDONE pass; slow lookups Unbound would answer later fail
- Where: `proxy:302`, `:359-363`, `:613-627`; `module:7676-7688`.
- Scenario / consequence: inside Unbound the module always gets MODDONE (the iterator reports failure through
  `return_rcode`), which is where the SafeSearch CNAME redirect plants, chases and falls back to the baked address.
  A SafeSearch CNAME name (duckduckgo.com) whose own resolution is slower than 5 s gets SERVFAIL where Unbound
  mode gives the baked address; ordinary slow names SERVFAIL at 5 s where Unbound alone would answer later, and
  are logged as `servfail`.
- Reach: supported (`ii:C6`) / default (`st:C14`). Confidence: suspicion.
- Lenses: `ii:C6`, `st:C14`, `ii:§3a`, `res:§3a`.
- Settle: compare with Unbound's own client-facing timeouts.

### M24. "One log line per burst" flags reset only when the count reaches zero: later overloads are never logged
- Where: `proxy:505-513`, `:552-554`, `:567-571`, `:586-588`.
- Scenario / consequence: `tcp_overloaded` clears only when `_clients` is empty, `udp_overloaded` only at
  `udp_inflight == 0`. A resolver with one long-lived DoT connection (normal for Private DNS) or steady UDP load
  never reaches zero: the cap is hit once in week 1 and again for hours in week 3, silently. The operator has one
  old line (undated, M27), no "overload ended" line although the message says "until the clients drain", and no
  drop counter.
- Reach: supported (`con:C11`, `fp:C2`, `res:C16`, `sib:5`, `ui:11`) / default (`st:C11`). Confidence: sure for the
  mechanism (`con:C11`), likely (`fp:C2`, `sib:5`, `st:C11`, `ui:11`), suspicion (`res:C16`).
- Lenses: `con:C11`, `fp:C2`, `res:C16`, `sib:5`, `st:C11`, `ui:11`.
- Settle: hold one client, hit the cap, relieve, hit again; count lines. Test gap: M119.

### M25. Degraded states are indistinguishable from healthy outside the log
- Where: `proxy:230-239`, `:696-704`, `:729-733`, `:749`.
- Scenario / consequence: a skipped `--listen` address, DoT off (certificate missing, unusable, passphrase-
  protected), DoT bound nowhere, upstream-block detection off: each is one log line and an otherwise normal
  process, exit code and pidfile. GUI shows running and converged while LAN clients get no DNS or DoT clients get
  connection refused; the log is not in the GUI either (M26). The skip policy is stated as intended; the missing
  display of the state is the candidate.
- Reach: supported. Confidence: sure.
- Lenses: `ui:2`.
- Settle: read end to end already; design decision on a status surface.

### M26. `dns_proxy.log` is not in the Log Browser; module tracebacks in proxy mode surface nowhere in the GUI
- Where: `P/unbound_shim.py:78-80`, `proxy:378`, `:468`; `src/usr/local/www/pfblockerng/pfblockerng_log.php:76-78`.
- Scenario / consequence: everything the proxy writes (start-up line, skipped addresses, DoT off, SERVFAIL causes,
  module `operate()` tracebacks) goes to `sys.__stderr__`, so to `dns_proxy.log`, which appears in no `*.php` list
  (`py_error.log` does). In Unbound mode a module exception surfaces through Unbound's log. The operator needs a
  shell.
- Reach: default. Confidence: sure.
- Lenses: `ui:3`.
- Settle: PHP side (out of scope) is the consumer.

### M27. Proxy log lines carry no timestamp
- Where: `P/unbound_shim.py:80` (`pfb_dns_proxy warning: ...`); `daemon -o` adds none.
- Scenario / consequence: the operator cannot tell when an event happened or match it to `dnsbl.log` or the
  Resolver log; the log is unrotated, so old and new lines are indistinguishable.
- Reach: default. Confidence: sure (`daemon(8)` behaviour from memory).
- Lenses: `ui:4`.

### M28. DoT fails open at the service level: certificate or bind failure leaves plain DNS serving with one log line
- Where: `proxy:696-704`, `:724`, `:732-733`.
- Scenario / consequence: certificate deleted or replaced with a passphrase-protected key while DoT is on.
  Clients that fall back from DoT send queries in clear text; nothing but the log tells the operator. Port 853 is
  closed, so strict clients fail instead of downgrading.
- Reach: supported. Confidence: sure (behaviour), documented as intended.
- Lenses: `sec:C12`.

### M29. DoT certificate, `sslcertref` and `tlsport` are read once; no change to them restarts the proxy
- Where: `P/pfsense_dot.py:62-87`, `proxy:724`; `inc:4040`.
- Scenario / consequence: the rc script carries only `--dot --pfsense-config /cf/conf/config.xml`. A certificate
  renewed under the same refid (ACME), a different `sslcertref` or a new `tlsport` leaves the script text
  identical, so `ensure_running()` never restarts. The proxy serves the old certificate until it expires, or
  listens on the old DoT port, until an unrelated full reload. The PR lists renewal as a known limit but says "an
  apply performs [the restart] when the script changes"; it does not change. Also a `_dot_setup()` failure at
  start turns DoT off for the life of the process.
- Reach: supported. Confidence: likely.
- Lenses: `st:C3`.
- Settle: renew the certificate under the same refid, apply, check the served certificate.

### M30. A SERVFAIL from Unbound is logged and counted twice per client
- Where: `proxy:365-373`, `:409-413`; `module:7691-7695`, `:3497-3521`.
- Scenario / consequence: `resolve` gives the module a non-empty `return_msg` plus `return_rcode` for every
  upstream reply, errors included. On MODDONE the module calls `get_details_reply("reply", ...)` with the client
  (counts, writes a row); `_send` then fires `reply_servfail`, whose handler calls it again. Real Unbound has
  `return_msg == NULL` on SERVFAIL (memory), so the MODDONE call has no client, becomes `resolver`/127.0.0.1 and is
  not counted. Total-queries counter (+2) and `dns_reply.log` (two client rows) drift during an upstream outage or
  DNSSEC bogus; block percentages drift. Same shape for REFUSED and other error rcodes (a client-attributed "reply"
  row Unbound mode never wrote).
- Reach: default. Confidence: likely.
- Lenses: `ii:C2`, `ll:C1`.
- Settle: one SERVFAIL through `resolve` with `pfb_db_enqueue` spied.

### M31. Clients Unbound refuses are now counted, logged and DNSBL-evaluated
- Where: `proxy:368-372`; `module:7691-7693`.
- Scenario / consequence: a client outside the Resolver's access lists never reached the module in Unbound mode.
  In the proxy its queries are counted and logged (`reply`, REFUSED). Outside the stated limit "DNSBL runs before
  the ACL".
- Reach: supported. Confidence: likely.
- Lenses: `ii:C11`.

### M32. `reply_cache` / `reply_local` callbacks never fire: every forwarded answer is logged as `reply`; not in Known limits
- Where: `P/unbound_shim.py:7-10`, `:103-107`; `proxy:411-413`; `module:3501-3503`, `:3637-3643`, `:3849-3874`,
  `:7680-7690`; PR body.
- Scenario / consequence: reply logging on, a name Unbound answers from cache or from a host override.
  `dns_reply.log` never shows `cache` or `local` rows again; the cache-TTL conversion tied to `cache` no longer
  occurs (the TTL column is Unbound's remaining TTL); anything reading the type column (reports, widget) changes
  meaning. The shim docstring says so; the PR body says the module runs unchanged and lists no such difference.
- Reach: default. Confidence: sure by reading (mechanism), likely (consequence).
- Lenses: `cvc:C10`, `ii:C3`.

### M33. `qname_str` is escaped differently from Unbound's; the module matches and logs on that text
- Where: `P/dnswire.py:131-144` (`_label_text`); `P/unbound_shim.py:168-181`; `proxy:353-355`;
  `module:3200-3256`, `:3354-3393`.
- Scenario / consequence: Unbound's `dname_str` writes `?` for every octet outside `[A-Za-z0-9-_*]` (read by `ext:7`
  in `dname.c:664-671` of release-1.24.2; from memory in the others; `st:C15` instead recalls sldns escaping `;`
  `(` `)`). The shim passes printable octets raw and escapes others as `\.`, `\\`, `\DDD`. A wire label holding a
  literal dot (`["a.b","example"]`) becomes `a\.b.example.`; the module's dot-split suffix walk applies
  `b.example`'s verdict to a name not under it. Names with `,` `"` `<` `$` `;` etc. reach matchers, regex rules,
  the decision memo key and logs raw. Block decisions, attribution and log names differ between modes for crafted
  names. The module's `_log_text`/`_csv_row` appear to contain log injection.
- Reach: hostile / latent (`ext:7`), hostile (`ii:C5`, `sec:C15`), hostile / supported (`ll:C5`), supported
  (`st:C15`). Confidence: likely (`ext:7`), suspicion (others).
- Lenses: `ext:7`, `ii:C5`, `ll:C5`, `sec:C15`, `st:C15`.
- Settle: read `dname_str` / `sldns/wire2str.c` in the Unbound version pfSense ships; send a single-label-with-dot
  query for a listed parent.

### M34. Type and class names differ from Unbound's for every type outside the 21-entry table
- Where: `P/dnswire.py:35-57` (`_TYPE_NAMES`), `:85`; `P/unbound_shim.py:185`, `:189`, `:219`.
- Scenario / consequence: `qtype_str` / `rk.type_str` give `TYPE257`, `TYPE35`, `TYPE52`, `TYPE13`, `TYPE99` where
  Unbound gives `CAA`, `NAPTR`, `TLSA`, `HINFO`, `SPF`; `qclass_str` gives `CLASS3` for `CH`. The module writes
  these into `dns_reply.log` and `dnsbl.log`; anything grouping or filtering on the column changes when the proxy
  is on. Module comparisons use only names in the table, so decisions are unaffected.
- Reach: default. Confidence: sure (`ii:C4`), likely (`ll:C4`; Unbound's names from memory).
- Lenses: `ii:C4`, `ll:C4`. Related test gap: M118 (`TYPE65` for HTTPS).

### M35. The SafeSearch chase keeps only the target's answer records: TC and rcode of the chase reply are dropped, the first lookup's rcode survives
- Where: `proxy:368-376`, `:393-404`.
- Scenario / consequence: (a) UDP client, target answer truncated by Unbound (TC=1, partial or empty answers): the
  client gets a complete-looking NOERROR answer from the partial set, or the baked fallback, with TC clear, so it
  never retries over TCP and gets a different answer than a TCP/DoT client. The UDP chase is not retried over TCP.
  (b) Chase answers NXDOMAIN/SERVFAIL, original NOERROR: client gets NOERROR with a lone CNAME or the baked
  address where Unbound's iterator would give the target's rcode. (c) Original lookup SERVFAIL/REFUSED, chase
  without address, no baked address: the client gets the stale error rcode instead of the lone CNAME that
  `test_no_chased_address_and_no_baked_address_leaves_the_client_the_lone_cname` describes. The chase also drops
  the client's CD bit, the authority section, and always advertises 1232.
- Reach: supported (SafeSearch CNAME names). Confidence: likely (`ll:C3`, `st:C10`), suspicion (`sib:7`).
- Lenses: `ll:C3`, `st:C10`, `sib:7`.
- Settle: FakeUnbound returning TC=1 (and NXDOMAIN) for the target over UDP, compare with the TCP answer.

### M36. A failed SafeSearch chase falls back to the baked address with no log line
- Where: `proxy:384-404`.
- Scenario / consequence: Unbound answers the first forward, then times out on the target: `wire is None` gives
  `answers = []` silently (the main path warns). The client gets a possibly stale baked address after up to twice
  the timeout and nothing records that Unbound failed.
- Reach: supported. Confidence: suspicion (the fallback is tested and may be intended).
- Lenses: `fp:C9`.
- Settle: whether a baked answer is the wanted result for an Unbound timeout.

### M37. Replies the proxy builds are never fitted to the client's UDP size: no truncation, no TC, always EDNS 1232
- Where: `proxy:245-260`, `:398-402`; `P/dnswire.py:299-334`.
- Scenario / consequence: `_answer` and `_error` ignore the client's advertised size and the 512-octet limit
  without EDNS. The only large self-built reply is a chased SafeSearch answer (CNAME plus all target records, with
  RRSIGs when DO is set): a small-buffer client gets a broken reply; a spoofed source gets amplification; above
  65,507 octets `sendto` fails into the default no-op `error_received` and the client times out. Chased answers
  are appended without checking that they answer `target`. The EDNS version of the query is not looked at (version
  != 0 hitting a block gets a version-0 answer, not BADVERS); the client's EDNS options (cookies) are not echoed.
- Reach: latent (`ll:C10`), supported narrow (`res:C8`), supported (`st:C16`, `sec:C10`). Confidence: likely
  (`res:C8`), suspicion (others).
- Lenses: `ll:C10`, `res:C8` (part), `st:C16`, `sec:C10`, `res:§3c`, `sec:§3a`.
- Settle: chase a CNAME whose target answers with a large RRset over UDP without EDNS.

### M38. An encode failure or an over-64 KiB reply in `_send` loses the reply; the cause lands in a different log per transport
- Where: `proxy:382`, `:406-418`, `:465-468`, `:515-554`, `:545`, `:584`; `P/dnswire.py:5`, `:379`.
- Scenario / consequence: `_send` runs after `resolve`'s `try`. `dnswire.encode` raises `struct.error` for rdata
  over 65,535 octets and `ValueError` for a name it cannot encode (a module record whose owner name cannot be
  encoded; TXT total length not validated); `struct.pack("!H", len(reply))` raises for a re-encoded chased TCP
  answer over 65,535 (rdata names are written expanded, plus the CNAME). UDP: task fails, one `query task failed`
  line, no reply. TCP/DoT: the exception leaves `_tcp_client` (catches `OSError` only), the connection dies, and
  asyncio reports through the root/`asyncio` logger, which after `boot()` points at the module's `py_error.log`
  (or nowhere), not `dns_proxy.log`.
- Reach: latent. Confidence: likely (`fp:C16`, `res:C8`), suspicion (`sib:9`, `th:§4c`). No module path found that
  builds such a record today.
- Lenses: `fp:C16`, `sib:9`, `res:C8` (part), `th:§4c`.
- Settle: an answer close to 64 KiB through the chase over TCP; a module record with an unencodable owner.

### M39. Observer reports larger than the Unix datagram limit (or the proxy's own caps) are lost silently; sender and receiver do not share limits
- Where: `P/pfb_upstream_observer.py:84-94`; `proxy:95-97`, `:275-287`, `:445-452`.
- Scenario / consequence: FreeBSD limits an AF_UNIX datagram to 2048 bytes (`unpdg_maxdgram = 2*1024`, read by
  `ext:6` in `uipc_usrreq.c` releng/14.0 and 13.2; other lenses recall 2048 or 8192 from memory). The proxy accepts
  8 options of 4 KiB each (about 66 KiB of JSON) and Linux, where tests run, allows it. An upstream reply whose
  EDNS options total more than about 900 bytes (padding from a TLS forwarder is doubled by hex, long EDE text,
  NSID, cookie) fails `sendto` with EMSGSIZE, swallowed by `except OSError` with no line. Separately a report with
  more than 8 options or one option over 4 KiB is rejected whole, not trimmed; the comment "4 KiB: more than an
  upstream UDP reply holds" is false for TCP/DoT upstreams (up to 64 KiB). The first such report sets
  `_malformed_reported`, so a later truly malformed one is never reported (`ui:§a`: once per process by design).
  Result: exactly the upstream blocks with rich EDE data are not logged or counted, on pfSense only.
- Reach: supported (`cvc:C8`, `ext:6`, `ll:C12`, `res:C6`, `sib:13`, `st:C6`) / latent (`fp:C19`, `ii:C8`).
  Confidence: likely (`cvc:C8`), suspicion (others).
- Lenses: `cvc:C8`, `ext:6`, `fp:C19`, `ii:C8`, `ll:C12`, `res:C6`, `sib:13`, `st:C6`, `ui:§a`.
- Settle: `sysctl net.local.dgram.maxdgram` on the supported pfSense versions; send a 2100-byte (or 3 KiB)
  datagram to the socket on FreeBSD; a padded DoT forwarder.

### M40. Observer reports are dropped silently whenever the proxy's single loop is busy
- Where: `P/pfb_upstream_observer.py:80-94` (non-blocking `sendto`, `OSError` swallowed); `proxy:420-431`,
  `:595-596`, `:96`.
- Scenario / consequence: the receiver is the one event-loop thread that also runs every `operate`, every blocking
  log write (M5) and shares the GIL with a rebuild, or is blocked in `deinit`. The Unix datagram receive buffer
  (FreeBSD 16 KiB, about 50 reports; read by `ext:6`) fills, `sendto` fails with ENOBUFS/EAGAIN, no count. Upstream
  blocks are under-counted exactly in busy periods. Each upstream response also costs a `json.loads` and a module
  callback on the loop, and a `json.dumps` plus syscall under the GIL inside Unbound.
- Reach: supported (forwarding mode under load or during a rebuild). Confidence: suspicion.
- Lenses: `con:C13`, `res:C7`; scenario B of `ext:6`.
- Settle: measure report loss at a few thousand upstream responses/s.

### M41. The observer swallows permanent `sendto` errors: upstream-block detection can be dead with nothing in any log
- Where: `P/pfb_upstream_observer.py:91-94`; `proxy:445-448`.
- Scenario / consequence: EACCES (proxy started without `--user`: the 0600 socket made after the drop is root's
  and Unbound runs as `unbound`), ENOENT (the proxy could not create the socket, working directories differ, or
  M43), EMSGSIZE (M39). Dropping silently is right for a full queue or a restart window, not for an error that
  never clears. The proxy logs only when it failed to create the socket.
- Reach: latent (the rc script always passes `--user unbound`). Confidence: likely (`fp:C11`), sure (`st:C5`).
- Lenses: `fp:C11`, `st:C5`, `sib:§3b`; second half of `ll:C19`.

### M42. Observer socket: bind then `chmod 0600` leaves a umask window; reports are trusted from any writer; `lstat`/`unlink`/`bind` in a directory another uid owns
- Where: `proxy:437-449`, `:267-291`; `P/pfb_upstream_observer.py:80-92`.
- Scenario / consequence: (a) proxy started with umask 0: for a moment any local user can send a report. (b) Any
  process running as `unbound` can send reports and the `client` in a report is believed: forged "upstream block"
  rows in `dnsbl.log` attributed to any client address, and a forged Upstream counter. No code execution (the
  report is validated field by field). With umask 022 the window gives nobody write access and `/var/unbound`
  belongs to `unbound`, so reach is narrow.
- Reach: latent (`sec:C8`), hostile (`ll:C19`). Confidence: suspicion.
- Lenses: `sec:C8`, `ll:C19` (part), `con:§3a`, `ii:§3b`.
- Settle: read the rc environment's umask.

### M43. `stop()` unlinks whatever is at the observer path and `serve_observer` replaces it unprotected: a second instance orphans the survivor's socket
- Where: `proxy:437-448` (`lstat`, `unlink`, `bind`, `chmod`), `:494-499`.
- Scenario / consequence: a second proxy starts in the same `--module-dir` while the first runs (manual start; a
  stop that gave up after KILL, `inc:4093-4095`, followed by a later start; a test). It unlinks the first one's
  live socket and binds its own; when either stops it removes the path. The survivor keeps a bound socket with no
  name; the observer's `sendto` fails with ENOENT for ever, silently (M41).
- Reach: latent (the rc script's `rc_stop || return 1` refuses to start over a live proxy). Confidence: sure for
  the mechanism (`con:C14`), likely (`st:C4`).
- Lenses: `con:C14`, `st:C4`.

### M44. The observer report format is a two-process contract; after an upgrade Unbound keeps the old observer loaded
- Where: `P/pfb_upstream_observer.py:84-90`, `proxy:267-291`; `pfblockerng_install.inc:774-781`; `inc:331`.
- Scenario / consequence: install re-stages `/var/unbound/pfb_upstream_observer.py` and restarts the proxy; no
  Unbound restart tied to the observer file was found (the module fingerprint covers only `pfb_unbound.py` and
  `pfb_dnsbl_regex_rules.py`). After an upgrade that changes the report keys the proxy rejects every report, warns
  once, and detection is off until Unbound restarts.
- Reach: supported. Confidence: suspicion (not verified whether install always restarts Unbound for another
  reason).
- Lenses: `st:C7`.

### M45. A non-QUERY opcode with no reply from Unbound gets no answer and no log line; the docstring says silence is a SERVFAIL
- Where: `proxy:27`, `:337-338` (`return await forward(wire)`), `:544`.
- Scenario / consequence: NOTIFY, UPDATE or STATUS arrives while Unbound is down, slow or drops it. UDP: silence.
  TCP/DoT: nothing written, the connection stays open and the client waits for its own timeout. The two sibling
  forward sites (`:348-351`, `:360-363`) answer SERVFAIL and warn. `T/test_frontend_e2e.py:192` pins only the
  answered case.
- Reach: latent (`cvc:C13`), default (`fp:C10`), supported (`ll:C6`, `sib:2`). Confidence: sure (`cvc:C13`,
  `fp:C10`, `sib:2`), suspicion (`ll:C6`).
- Lenses: `cvc:C13`, `fp:C10`, `ll:C6`, `sib:2`, `st:§3b`; unasserted per `th:§2`.

### M46. TCP and DoT queries on one connection are answered strictly one at a time
- Where: `proxy:537-546`, `:642-659`.
- Scenario / consequence: a phone on DoT (Android Private DNS, stubby) sends ten queries; the first needs a slow
  recursion or gets no answer. The other nine wait up to 5 s (10 s with M21), though several could be answered
  from the block list or Unbound's cache at once. Unbound itself answers pipelined queries out of order. No test
  sends two queries without waiting for the first reply.
- Reach: supported. Confidence: sure.
- Lenses: `con:C5`.

### M47. All module work, parsing and rrset building run synchronously on the one event loop
- Where: `proxy:321-325`, `:358`, `:365-372`; `P/unbound_shim.py:196-227`; `P/dnswire.py:131-140`, `:269`.
- Scenario / consequence: a large upstream reply (up to 65,535 octets, about 5,950 RRs, each owner up to 127
  pointer hops) is parsed, converted and handed to the module; or `operate` blocks (operator regex rules on a
  client-chosen name up to four times the wire length after escaping, a synchronous fallback write, sqlite or file
  work). Every client and every timer stalls; `wait_for` fires late so slots are held longer than stated. Inside
  Unbound the module ran on one of several threads.
- Reach: supported (`res:C10`), hostile (`sec:C11`). Confidence: suspicion (cost of large replies not measured;
  whether a shipped or typical regex is super-linear not checked).
- Lenses: `res:C10`, `sec:C11`, `sec:§3b`.

### M48. GIL sharing with the reload thread slows every query during a list rebuild
- Where: `proxy:321-325` and the whole loop; `module:919-955`, `:6186` (`rebuild_and_swap` on a thread).
- Scenario / consequence: inside Unbound only the two `operate` calls need the GIL; in the proxy every step does
  (receive, parse, PROXYv2 header, socket creation, relay). Each return from `select` waits for the CPU-bound
  builder (5 ms switch interval): latency rises by several 5 ms waits per query for the length of every zero-
  downtime update, throughput drops, and M1/M20's cap is reached sooner. A list swap can stall queries Unbound
  would have served from cache.
- Reach: default. Confidence: suspicion (not measured).
- Lenses: `con:C15`, `st:§3a`.

### M49. Every reload restart cancels accepted in-flight queries and closes clients without draining
- Where: `proxy:487-503`; `inc:13538-13542`.
- Scenario / consequence: `stop()` closes servers, closes every client writer, cancels all tasks, then
  `shutdown(module)`. Queries already read get no reply; datagrams still in the socket buffer are discarded. The
  proxy is restarted on every non-swap reload and on a script change, so each such apply drops in-flight queries.
- Reach: default. Confidence: likely (the lens notes a later stage may rate it accepted for an experimental
  feature).
- Lenses: `st:C12`.

### M50. Header-only FORMERR (and block answers) are sent to any source before Unbound's ACL, with no response rate limit
- Where: `proxy:334-344`.
- Scenario / consequence: spoofed UDP packets with `qdcount != 1`, or with a listed name, from any address that
  reaches the listener: reflection toward the spoofed address from an address the Resolver would refuse or drop;
  for listed names a small amplification (answer record plus OPT). An outsider can test which names are on the
  block list. Only the block-answer half is in the PR's known limits.
- Reach: hostile. Confidence: sure.
- Lenses: `sec:C5`; `ext:§3a` notes the ordering as known.

### M51. The descriptor total the caps allow is never compared with the process limit
- Where: `proxy:89-90`, `:613-622`.
- Scenario / consequence: 512 UDP upstream sockets + 128 client connections + 128 upstream TCP + 2 per listen
  address + 1 per DoT address + observer + module files and sqlite: about 800 plus, before M2's leak. Where the
  soft limit is 1024 or lower the caps cannot be reached: forwards fail (SERVFAIL plus a log line each) and
  asyncio pauses accepting for 1 s per EMFILE. No `RLIMIT_NOFILE` handling exists.
- Reach: supported. Confidence: suspicion (pfSense's limit for a `daemon(8)` child not checked).
- Lenses: `res:C13`, `sec:§3c`.

### M52. `Frontend.stop()` neither cancels nor awaits TCP/DoT handler tasks; a handler can call the module after `deinit`
- Where: `proxy:460-468`, `:480`, `:487-503`, `:523-532`, `:759-762`; `P/unbound_shim.py:463-481`.
- Scenario / consequence: `stop()` tracks only UDP tasks. A stream handler suspended in `await forward(wire)` is
  not cancelled; a connection accepted just before `server.close()` adds its writer to `_clients` after the close
  loop and is not closed at all; `server.wait_closed()` is not awaited. Where the loop lives on after `serve()`
  returns (`serve(stop=...)`, which every test uses; any embedding), the handler resumes and calls
  `module.operate(MODDONE)` on a de-initialised module whose shim names were removed from `builtins`: `NameError`
  or closed DB/log state, then a write to a closed transport; in tests, tasks and state leak into the next test.
  `_handle` tasks cancelled before their first step never decrement `udp_inflight` (matters only for a reused
  Frontend). Under `asyncio.run` leftovers are cancelled at teardown, after `shutdown(module)`.
- Reach: latent in production. Confidence: likely (`con:C8`, `res:C11`), suspicion (`sib:8`).
- Lenses: `con:C8`, `res:C11`, `sib:8`, `cvc:§3b`.

### M53. SIGTERM before the handlers are installed ends the process by default action, without `deinit`
- Where: `proxy:736` (`boot`), `:743-757` (handlers added only after listeners, observer, `on_ready` and the
  "listening on" line); `T/frontend_helpers.py:337-345`.
- Scenario / consequence: a restart requested while the proxy is still starting (the apply path can do this).
  After `init_standard` returned and before `:757` the watcher, DB and log threads already run: they die mid-work
  with no flush, the observer socket file stays. `serve()` logs "listening on" before installing the handlers, so
  any supervisor or helper that treats that line as "ready" and then signals gets `-15`, not a clean stop
  (`running_proxy` would see `assert -15 == 0` if a caller sent no query first; all four current callers do).
- Reach: supported (`con:C10`), default (`ts:C18`, outside lens). Confidence: suspicion.
- Lenses: `con:C10`, `ts:C18`.
- Settle: send TERM in the window and inspect `/var/unbound` and the status ledger.

### M54. "None is lost while the module boots" holds only up to the socket buffer; what is kept is answered late, all at once
- Where: `proxy:204-209`, `:736`, `:743`.
- Scenario / consequence: `boot` blocks the loop for the whole list load (many seconds with large lists);
  datagrams queue in a finite kernel buffer (about 42 KiB on FreeBSD, from memory: a few hundred queries), TCP in a
  backlog of 100. Beyond that queries are lost on every start and supervised restart. Those kept are processed
  after boot although their senders gave up or retried: a burst of stale forwards to Unbound, each able to hold an
  in-flight slot, replies to ports that may be closed or reused, and each retried query answered several times.
- Reach: default (each restart). Confidence: likely (`cvc:C11`, `res:C5`, `con:C17`), suspicion (`ext:16`).
- Lenses: `cvc:C11`, `ext:16`, `res:C5`, `con:C17`.
- Settle: `sysctl net.inet.udp.recvspace` on pfSense and the measured boot time with a large feed set.

### M55. The privilege drop clears supplementary groups; the docstring says they are set to the user's
- Where: `proxy:21-23`, `:149-157`; `T/test_privilege_drop.py:1-4`, `:246-248`.
- Scenario / consequence: `os.setgroups([])`, not `os.initgroups(name, gid)`; Unbound itself uses `initgroups`. A
  file the module reaches only through a supplementary group of `unbound` is readable in Unbound mode and not in
  the proxy; on pfSense `unbound` has no such group today, so the effect is the wrong statement. Also:
  `drop_privileges` says root-to-root "changes nothing" but clears root's groups; a non-root start with `--user
  <self>` fails at `setgroups` (EPERM) though the docstring says it "works"; on FreeBSD before 15 `setgroups(0)`
  keeps the effective-gid slot (memory), so the test's `Groups: []` assertion is Linux-only.
- Reach: supported (`cvc:C6`), default (`fp:C21`), latent (`ext:13`, `ii:C10`, `ll:C8`). Confidence: sure for the
  doc/code mismatch (`cvc:C6`, `fp:C21`), suspicion for an effect (`ext:13`, `ii:C10`, `ll:C8`).
- Lenses: `cvc:C6`, `ext:13`, `fp:C21`, `ii:C10`, `ll:C8`.
- Settle: `id unbound` on pfSense.

### M56. "no reply from Unbound" is logged for failures that are the proxy's own
- Where: `proxy:613-627`, `:350`, `:362` (comment at `:621`).
- Scenario / consequence: `_forward_udp` and `_TcpUpstream` return `None` for `OSError` from socket creation (out
  of descriptors, no route), for ECONNREFUSED and for a timeout; the errno is discarded. With EMFILE in the proxy
  the operator investigates a healthy Unbound. Deliberate
  (`test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail` pins one warning), but untrue for
  that case.
- Reach: default. Confidence: sure.
- Lenses: `fp:C6`; same symptom from a bad `--upstream` host in M67 and a bad `--timeout` in M63.

### M57. A failing log sink turns into failed queries and an unclosed connection
- Where: `P/unbound_shim.py:78-80` and every `log_*` call site.
- Scenario / consequence: stderr becomes unwritable (the `daemon(8)` supervisor is killed: EPIPE; or a full disk).
  `log_warn` in `_turn_away` raises before `writer.close()`: an over-cap connection is never closed. `log_err`
  inside `resolve`'s `except` raises: no SERVFAIL. `log_err` in `_task_done` raises inside a done callback. In
  `--no-module` mode the `OSError` is swallowed by `_tcp_client` and the connection just closes.
- Reach: latent. Confidence: likely.
- Lenses: `fp:C12`, `ext:§3c`.

### M58. A failure in `Frontend.stop()` skips the module's `deinit` and the stderr restore
- Where: `proxy:759-762`, `:487-503`.
- Scenario / consequence: `stop()` suppresses only `FileNotFoundError` on the observer unlink. Another `OSError`
  (directory permissions changed; the path is relative and the cwd changed) ends `stop()` before it cancels query
  tasks; `module.deinit` never runs, queued counter and log writes are not drained, and the traceback is likely
  lost because `sys.stderr` is still the module's logger.
- Reach: latent. Confidence: sure.
- Lenses: `fp:C13`.

### M59. Sockets leak when `Frontend(...)` or `serve_listeners` fails part-way
- Where: `proxy:741-744`, `:470-485`.
- Scenario / consequence: `Frontend(module, parse_hostport(args.upstream), args.timeout)` sits between the two
  `try` blocks: if it raises, bound listeners are not closed and the booted module is not shut down.
  `serve_listeners` hands sockets to asyncio one at a time; if one fails, those not yet handed over (every DoT
  listener when the plain call fails) are never closed. Small in the CLI (process exits); in-process callers keep
  bound sockets and an installed shim.
- Reach: latent. Confidence: sure.
- Lenses: `fp:C14`. Test gap: M116.

### M60. `install()` is not undone when `os.chdir` fails
- Where: `P/unbound_shim.py:443-449`; `proxy:119`.
- Scenario / consequence: `_saved` is set, builtins injected and `sys.path` extended before `chdir`, outside the
  `try`; `boot()` calls `install()` outside its own `try`. `--module-dir` missing or inaccessible after the drop:
  the CLI exits with a truthful traceback; in-process the next `install()` raises `shim already installed;
  uninstall() first`, hiding the first cause. `test_install_failure_leaves_nothing_behind` covers only a failing
  import.
- Reach: latent. Confidence: sure.
- Lenses: `fp:C15`, `ll:C9`.

### M61. `bind()` reports a wrong reason for a name-resolution failure
- Where: `proxy:213-226`.
- Scenario / consequence: `socket.gaierror` is an `OSError` whose `errno` is an EAI code; `os.strerror()` prints
  `Unknown error -2` on Linux (probed by `fp:C7`, `ui:5`, `cvc:C14`) and, on FreeBSD where `EAI_NONAME` is 8 (read
  in `netdb.h` by `ext:8`), `Exec format error`. Reached by a `--listen` value that is not an address literal
  (`300.1.1.1`, a host name, a stale scoped address). Such a value also makes `bind()` do a blocking DNS lookup at
  startup while `/etc/resolv.conf` points at this proxy, which is not serving yet: a startup stall (`ext:8`). The
  message also does not say whether TCP or UDP failed.
- Reach: latent (PHP passes validated literals); `fp:C7` says supported. Confidence: sure.
- Lenses: `ext:8`, `ui:5`, `cvc:C14` (part), `fp:C7` (part), `ll:C7` (part), `sib:10` (part).

### M62. `--port` has no range check: `OverflowError` escapes as a traceback and a relaunch loop
- Where: `proxy:673`, `:213`, `:219-226`, `:765-771`.
- Scenario / consequence: `--port 70000` (or negative): `create_server` raises `OverflowError`, not `OSError`;
  `bind()` re-raises, `main()` does not catch: traceback instead of the documented "logged and skipped / exits 1
  with the reason", then M10's loop. `--upstream` is validated at parse time, `--port` is not.
- Reach: latent (PHP clamps to 1..65535). Confidence: sure (run by `ui:6`, `cvc:C14`), likely (`ext:9`).
- Lenses: `ext:9`, `ui:6`, `cvc:C14` (part), `fp:C7` (part), `ll:C7` (part), `sib:10` (part).

### M63. `--timeout` accepts `0`, negative, `nan` and `inf`
- Where: `proxy:678`.
- Scenario / consequence: `--timeout 0` or `-1`: every `wait_for` expires at once, every forwarded query is a
  SERVFAIL with a line that blames Unbound. `inf` removes the bound the docstring promises. Parse confirmed by run;
  `wait_for(nan)` not checked.
- Reach: latent (PHP never passes it). Confidence: sure.
- Lenses: `ui:8`, `sib:10` (part).

### M64. `--port 0` is accepted: each `--listen` address gets a different ephemeral port
- Where: `proxy:673`, `:213-219`.
- Scenario / consequence: the proxy serves on ports nobody asked for; only the log line says which. A test seam
  (`T/test_no_module.py:255`) exposed as valid operator input. With port 0 `bind()` also picks a TCP port and
  assumes the same UDP number is free (M138).
- Reach: latent. Confidence: likely.
- Lenses: `ui:7`, `ts:§3a`.

### M65. `--listen ''` is accepted and binds the IPv4 wildcard
- Where: `proxy:672`, `:210-213`, `:725`.
- Scenario / consequence: an empty shell variable in a hand-written command: `['']` is truthy so the default is
  not applied; `bind('', 0)` bound `0.0.0.0` (run). The proxy listens on every IPv4 address; a wildcard UDP socket
  cannot answer from the queried address, so multi-homed clients get replies from the wrong source. Log shows
  `listening on :53`.
- Reach: latent. Confidence: sure.
- Lenses: `ui:9`.

### M66. IPv6 addresses are displayed as `host:port` without brackets
- Where: `proxy:225`, `:750`.
- Scenario / consequence: `listening on ::1:53`, `cannot listen on fd00::1:53` (reads as an address).
  `parse_hostport` accepts the bracket form, so the program prints a form it would not unambiguously read back.
- Reach: default (`::1` is always a listen address). Confidence: sure.
- Lenses: `ui:10`.

### M67. `parse_hostport` checks the port only: a wrong `--upstream` host starts and answers SERVFAIL to everything
- Where: `proxy:179-183`, `:690`.
- Scenario / consequence: `--upstream localhots:5353`: the process logs `listening on ...; upstream localhots:5353`
  and every query is "no reply from Unbound" (M56). `isdigit()` also lets Unicode digits through to `int()`;
  harmless.
- Reach: latent. Confidence: suspicion.
- Lenses: `ui:16`.

### M68. TCP and UDP sockets of one listener get different options (`IPV6_V6ONLY`, `SO_REUSEADDR`)
- Where: `proxy:210-219`, `:163-176`.
- Scenario / consequence: `create_server` sets `IPV6_V6ONLY=1` and `SO_REUSEADDR` on TCP; UDP gets neither. Where
  `v6only=0` (Linux default; FreeBSD when the sysctl is changed) `--listen :: --listen 0.0.0.0`: the second UDP
  bind fails with EADDRINUSE and `bind()` drops that whole listener, TCP and DoT included; IPv4 UDP arrives on the
  v6 socket as mapped addresses; `--listen ::` alone serves IPv4 over UDP but not TCP. A wildcard UDP socket replies
  from a kernel-chosen source address. Linux test results do not predict FreeBSD for wildcard listens.
  `proxy_endpoints` has code for exactly the dual-stack wildcard case, so the mode is meant to work.
- Reach: latent (the launcher passes explicit addresses only). Confidence: likely.
- Lenses: `ext:11`, `sib:6`, `ll:§3a`. Related cleanup: M166.

### M69. On FreeBSD a TCP socket with `SO_REUSEADDR` can bind a specific address while another process holds the wildcard: DoT "port in use is skipped" does not hold
- Where: `proxy:213` (TCP), `:733` (DoT, `udp=False`); claim `:37-39`; `T/test_listen_errors.py:137-172`.
- Scenario / consequence: Unbound (old config), HAProxy or nginx holds `*:853`; the proxy's `192.0.2.1:853` bind
  succeeds and takes that address's traffic. For plain DNS the UDP bind (no `SO_REUSEADDR`) fails and removes the
  listener, so the outcome matches; DoT has no UDP bind. Tests use a specific-address occupant on Linux and cannot
  see it.
- Reach: latent. Confidence: suspicion (`in_pcbbind` behaviour from memory).
- Lenses: `ext:10`.
- Settle: on FreeBSD, listen on `*:853`, then start the proxy with `--dot`.

### M70. Unbound options keyed on the incoming interface stop matching in proxy mode
- Where: every query reaches Unbound on `127.0.0.1@5353`.
- Scenario / consequence: `interface-view`, `interface-action`, `interface-tag` no longer match.
- Reach / confidence: not stated (one-line outside-lens note).
- Lenses: `ext:§3b`.

### M71. Upstream replies are matched by position only (TCP) or by 16-bit id only (UDP); id and question are never compared
- Where: `proxy:605`, `:642-659`.
- Scenario / consequence: any event that leaves one extra frame in a TCP upstream connection (a late reply after
  a retry on a reused connection, an unsolicited frame): the client receives another query's answer (wrong id; a
  lax client accepts it). UDP: safe only because the socket is connected (loopback).
- Reach: latent. Confidence: suspicion (a timeout closes the connection, removing the obvious desync; no sequence
  built).
- Lenses: `sec:C9`, `ll:§3b`, `cln:§3c`, `con:§3b`, `res:§3b`.

### M72. `_answer` keeps only AA from `msg.rep.flags`: rcode bits of a message the module changed are dropped
- Where: `proxy:256-260`.
- Scenario / consequence: a module pass that edits an NXDOMAIN reply and leaves `return_rcode` at 0: the client
  gets NOERROR where Unbound (which encodes `rep->flags` whole) would send NXDOMAIN.
- Reach: latent. Confidence: suspicion, outside lens (no such module path found today).
- Lenses: `cvc:C18`.

### M73. rrset grouping depends on record order: an RRSIG before the set it covers becomes its own rrset
- Where: `P/unbound_shim.py:196-227` (`_build_rrsets`); `module:7538`.
- Scenario / consequence: same answer, two orders, two different `reply_info`s: `an_numrrsets` differs (the
  module's CNAME validation gate is `r.an_numrrsets > 1`), and `get_details_reply()` writes the RRSIG rdata through
  `convert_other()` into `dns_reply.log`.
- Reach: supported. Confidence: suspicion (Unbound normally emits a set before its signatures; not checked for
  every section).
- Lenses: `st:C9`. Related test gap: M117.

### M74. TXT rdata is tokenised with `shlex.split`, not RFC 1035 master-file syntax
- Where: `P/dnswire.py:340-344`; `module:7501`.
- Scenario / consequence: `\DDD` is not decoded; a backslash inside quotes is kept unless before `"` or `\`; a
  single quote opens a quoted run outside double quotes; an unbalanced quote raises `ValueError`, so
  `set_return_msg` returns False and the query is MODULE_ERROR (SERVFAIL). Unbound parses the same text with
  sldns. Reachable through the deprecated `python_control` TXT reply if a control message ever contains `"`.
  `_soa_rdata` also accepts `+5` and `1_000` through `int()`.
- Reach: latent. Confidence: suspicion.
- Lenses: `ext:17`, `ll:C13`.

### M75. A zero-length upstream TCP frame is relayed
- Where: `proxy:642-659`, `:348-352`, `:337-338`.
- Scenario / consequence: `readexactly(0)` returns `b""`; in `--no-module` mode and on the opcode path it goes to
  the client as an empty frame or datagram; in module mode it is a parse error and a SERVFAIL with a traceback.
  Needs a misbehaving upstream.
- Reach: latent. Confidence: suspicion.
- Lenses: `ll:C14`; `th:§2` notes a mutant that sends an empty datagram/frame back passes.

### M76. An intermediate CA entry with an empty `crt` turns DoT off
- Where: `P/pfsense_dot.py:50-59`, `:39-47`.
- Scenario / consequence: `_ca_chain` calls `_decode`, which raises `DotConfigError` for an empty field; pfSense's
  own chain builder appends an empty string and goes on (memory). DoT that Unbound served is off under the proxy,
  with one error line.
- Reach: latent. Confidence: suspicion.
- Lenses: `ll:C11`.

### M77. A CA reference that does not resolve, or a loop, ends the chain silently
- Where: `P/pfsense_dot.py:50-59`.
- Scenario / consequence: certificate whose `caref` names a CA deleted from the Certificate Manager: DoT is served
  with an incomplete chain and no log line; strict clients fail validation while everything reports DoT as on.
- Reach: supported. Confidence: suspicion (pfSense's own chain builder may do the same; not checked).
- Lenses: `ui:14`.

### M78. The DoT error shows raw OpenSSL text
- Where: `P/pfsense_dot.py:112-113`.
- Scenario / consequence: a key that does not match its certificate: `[SSL] PEM lib (_ssl.c:NNNN)`. The operator
  learns DoT is off but not what to change; the other DoT messages name the setting.
- Reach: supported. Confidence: suspicion (exact text depends on the OpenSSL build).
- Lenses: `ui:15`.

### M79. `sec_status_secure = 4` in the shim; in Unbound it is 5
- Where: `P/unbound_shim.py:66-70`; Unbound `packed_rrset.h:189-207` (read: 4 is `sec_status_secure_sentinel_fail`).
- Scenario / consequence: nothing today (the shipped module imports only `indeterminate`/`insecure` and writes the
  literal `2`). Module code comparing or setting `secure` would behave differently in the proxy and inside
  Unbound.
- Reach: latent. Confidence: sure (mismatch).
- Lenses: `ext:12`. The drift guard that would catch it is too narrow: M152.

### M80. `_operate` ignores the return value of `module.operate`
- Where: `proxy:321-325`.
- Scenario / consequence: pythonmod treats a false return as `module_error`; the shim reads only `ext_state`. None
  today (`pfb_unbound.operate` always returns `True`). A module that returned `False` after setting
  `MODULE_FINISHED` would be obeyed.
- Reach: latent. Confidence: sure.
- Lenses: `fp:C20`.

### M81. DoT depends on asyncio internals not promised by the documentation
- Where: `proxy:534-536`.
- Scenario / consequence: the handler must reach `start_tls` before the transport reads the ClientHello. In 3.11
  this holds (handler task queued before the first read event; `pause_reading()` cancels the queued read handle;
  read in `streams.py:394-406`, `base_events.py:1261-1268`). A CPython change in a later appliance Python would
  show as DoT handshakes failing with garbage in `reader`.
- Reach: latent. Confidence: suspicion.
- Lenses: `ext:18`.

### M82. The DoT private key outlives its use
- Where: `proxy:724`; `P/pfsense_dot.py` `read_settings`, `server_context`.
- Scenario / consequence: `dot` (with `key_pem`) is held for the life of `serve()` though only `dot.port` is read
  after the context is built: the key stays in the memory of a process that drops to `unbound` and parses hostile
  input. A kill between the PEM write and the context exit leaves `pfb-dot-*/key.pem` (0600 in a 0700 root-owned
  directory) until `/tmp` is cleaned.
- Reach: latent. Confidence: suspicion.
- Lenses: `res:C15`.

### M83. The observer's `deinit` closes `_sock` but leaves the global set
- Where: `P/pfb_upstream_observer.py:60-63`.
- Scenario / consequence: Unbound reload: a response callback between `deinit` and the next `init_standard` calls
  `sendto` on a closed socket; the `OSError` is swallowed and the report lost. If `socket()` fails in a later
  `init_standard`, the stale closed socket stays referenced.
- Reach: supported. Confidence: suspicion (minor).
- Lenses: `res:C19`.

### M84. The proxy drops an observer report whose `client` is not an IP literal; the module in Unbound logs whatever string it gets
- Where: `proxy:277-280` vs `module:3903-3915`.
- Scenario / consequence: if pythonmod renders `query_reply.addr` in a form `ipaddress.ip_address` rejects, the
  block is not logged in proxy mode.
- Reach: supported. Confidence: suspicion (assumed plain `inet_ntop` output, in which case this cannot happen).
- Lenses: `sib:14`.
- Settle: read Unbound's `interface.i` for the exact string form.

### M85. SIGHUP keeps its default action
- Where: `proxy:756-757`.
- Scenario / consequence: a HUP kills the proxy; the supervisor relaunches it.
- Reach / confidence: not stated (outside-lens note).
- Lenses: `con:§3c`.

### M86. The proxy is not chrooted while the module inside Unbound sees paths under the chroot
- Where: deployment; `proxy` as module host.
- Scenario / consequence: whether log and database paths resolve to the same files in both modes is a PHP and
  deployment question; not traced.
- Reach / confidence: not stated (outside-lens note).
- Lenses: `fp:§3a`.

### M87. An unknown client in an observer report is logged as `127.0.0.1`
- Where: `module:3300-3301`.
- Reach / confidence: not stated (outside-lens note).
- Lenses: `sec:§3d`.

### M88. `_tcp_client` builds the PROXYv2 header before its `try`
- Where: `proxy:530-531`.
- Scenario / consequence: an exception there would leave the writer unclosed; no input found that makes it raise.
- Reach / confidence: not stated (outside-lens note).
- Lenses: `sib:§3c`.

### M89. The PR body and proxy docstring say the observer "relays each raw upstream response"; it relays facts, and the module gets an empty-section `DnsMsg`
- Where: PR body; `proxy:32`, `:267-269`, `:291`; `P/pfb_upstream_observer.py:84-90`; `module:3918-3940`.
- Scenario / consequence: nothing today (the module reads `rep.flags` and the options only). A later module
  change that reads the response's records in `inplace_cb_query_response` sees an empty reply in proxy mode and a
  full one inside Unbound. The observer's own docstring ("relays the facts and nothing else") contradicts the
  other two texts.
- Reach: default. Confidence: sure.
- Lenses: `cvc:C7`.

### M90. Comment "a pointer must point strictly backwards, so a loop is impossible by construction" is false
- Where: `P/dnswire.py:201-202`.
- Scenario / consequence: name `\x09aaaaaaaaa` at offset 12 followed by a pointer to 12: the read loops. No hang
  (each turn adds a label; the 255-octet cap ends it after at most 127 turns), but the statement names the wrong
  guard; anyone who removes the length cap relying on it gets an endless loop.
- Reach: hostile. Confidence: sure.
- Lenses: `cvc:C12`.

### M91. Gate evidence in the PR body is cited for other commits than the reviewed head
- Where: PR body "Evidence" (`pfb-body.md`).
- Scenario / consequence: gates quoted at `7d2b3b7fa`, bot findings at `30aab4ad1`; head is `8ce115ea`. Together
  with M14 (the body describes an older design) the evidence looks older than the head. Rules: `AGENTS.md` "claim
  without run artifact = ASSUMED"; `landing.md:78` "CI is green on the head SHA". The body also claims "every step
  ... has a red->green proof" without the frozen-RED table `testing.md` principle 1 describes (mechanically
  required only for release-plane diffs; not determinable from the snapshot).
- Reach: default. Confidence: suspicion.
- Lenses: `cvc:C17`, `pr:12`.
- Settle: re-run the gates at head; compare the PR's file list.

---

## Test gaps and gates

### M92. Two of the four new root-gated skips are missing from the skip allowlist: the skip gate goes red on every non-root run
- Where: `T/test_privilege_drop.py:254-258` (`NEEDS_ROOT` at `:34`); `tests/skip-allowlist.txt:79-81` (comment
  still says "these two"); `scripts/check_skip_allowlist.py:91-92`; `.github/workflows/test.yml:158-168`.
- Scenario / consequence: CI runs pytest as a non-root user, then the checker on the JUnit file; ids are matched
  byte for byte. `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir[nobody]`
  and `[root]` are unlisted: a red required check that is not a product defect, or (if that job is not wired for
  this path) two silent skips. Once listed, the `--no-module` drop has no executed proof in CI. A root run sees no
  skip, so the PR's `GATES: PASS` does not contradict this if the gates ran as root.
- Reach: default. Confidence: sure (`ts:C1`), likely (`pr:1`, `th:§4a`).
- Lenses: `pr:1`, `ts:C1`, `th:§4a`.
- Settle: `pytest T/test_privilege_drop.py --junitxml` as non-root, feed it to the checker.

### M93. Release of the UDP in-flight slot is never asserted
- Where: `proxy:586` (`udp_inflight -= 1`); `T/test_hostile.py:146`, `T/test_no_module.py` (UDP cap test).
- Scenario / consequence: mutant with the decrement removed passes all 14 files. Shipped, every UDP query after
  the first 512 in total is dropped until restart: UDP DNS dead for the network, one log line.
- Reach: default. Confidence: sure (mutation run).
- Lenses: `th:1`.

### M94. No test counts descriptors or upstream connections after use
- Where: `proxy:629` (`transport.close()` in `_forward_udp`), `:550` (`upstream.close()`), `:656`, `:661-664`
  (`_TcpUpstream.close`).
- Scenario / consequence: mutants that never close the per-query upstream UDP socket, do not close the upstream
  TCP connection when the client leaves, or make `_TcpUpstream.close()` a no-op all pass. Shipped: one fd leaks
  per forwarded UDP query until SERVFAIL for everything; one Unbound connection stays open per client connection
  ever made, exhausting Unbound's incoming TCP slots. `test_hostile.py`'s docstring promises "bounded time and
  descriptors"; only the EMFILE path is tested.
- Reach: default. Confidence: sure.
- Lenses: `th:2`.

### M95. No test binds or serves an IPv6 listener
- Where: `proxy:210` (`family = AF_INET6 if ":" in host`), `:526-531`, `:565-588`; all of `T/`
  (`::1` only as a parse value, `T/test_frontend_e2e.py:395`, and in pure-function tests); `inc:3554`, `:4037`.
- Scenario / consequence: mutant `family = AF_INET` always passes. Shipped, every IPv6 `--listen` address
  (production always passes `::1` and the Resolver's IPv6 addresses) fails to bind and is skipped; IPv6 clients
  and the firewall's own `::1` lookups get no DNS. Also unpinned: 4-tuple peers, scope ids on real sockets, the
  UDP socket of an IPv6 listener, an INET6 PROXYv2 header from a real peer.
- Reach: default. Confidence: sure.
- Lenses: `th:5`, `sib:11d`.

### M96. `shutdown()` is never asserted to call the module's `deinit()`
- Where: `proxy:132`; `T/test_frontend_e2e.py` shutdown tests (assert `sys.stderr` and `sys.modules` only).
- Scenario / consequence: mutant without `deinit` passes. Shipped, every proxy stop or restart loses queued
  `dnsbl.log` / `dns_reply.log` rows and counter writes and leaves watcher threads unstopped.
- Reach: default. Confidence: sure.
- Lenses: `th:4`.

### M97. `os.chdir(module_dir)` in `install()` is pinned only by a root-only test that CI skips
- Where: `P/unbound_shim.py:449`; `T/test_privilege_drop.py:206`; every other booting test does
  `monkeypatch.chdir(module_dir)` first.
- Scenario / consequence: mutant without `chdir` is green in a non-root run. Shipped: `daemon(8)` starts the proxy
  from another directory; the module reads `pfb_unbound.ini`, the manifest and feeds relative to the cwd and the
  observer socket is created relative to it: DNSBL boots without its data and upstream-block reports never arrive.
- Reach: default (CI). Confidence: sure.
- Lenses: `th:6`.

### M98. The real privilege drop is tested only by root-gated, Linux-only tests that CI skips; what remains is a mocked call-order test
- Where: `proxy:152-155`; `T/test_privilege_drop.py:34-36`, `:206`, `:246-254`; `tests/skip-allowlist.txt:80-81`.
- Scenario / consequence: mutants `setgid(pw_uid)`/`setuid(pw_gid)` swapped and `setgroups(os.getgroups())` pass
  even as root: fixtures have uid == gid (root 0/0, nobody 65534/65534; `unbound` is 59/59 on pfSense) and the
  "Groups: []" assertion cannot fail where the starting process has no supplementary groups. Tests read
  `/proc/PID/status` (Linux only), never FreeBSD. A drop that leaves the wrong gid or keeps root's groups ships
  green on the daemon that parses hostile packets.
- Reach: default (CI) (`th:7`), supported (`ext:15`), default (`cvc:C16`). Confidence: likely (`th:7`, `cvc:C16`),
  suspicion (`ext:15`).
- Lenses: `th:7`, `ext:15`, `cvc:C16` (part), `ts:§3b`.
- Settle: whether any CI leg runs as root; `scripts/check_skip_allowlist.py` on a CI JUnit file.

### M99. Timeouts on the client frame body and on all three upstream TCP steps are unasserted; no test makes the TCP upstream silent
- Where: `proxy:540`, `:647-658`; `T/frontend_helpers.py:182-232` (`FakeProxyUpstream(silent=True)` silences UDP
  only), `T/test_frontend_e2e.py:456`.
- Scenario / consequence: four mutants removing each `wait_for` pass. Shipped: a TCP/DoT client whose query
  Unbound accepts and never answers waits for ever and holds one of 128 slots; a client that sends a length prefix
  and stalls holds a slot for ever (128 such stop TCP and DoT for everybody). Every timeout branch of
  `_TcpUpstream` except closed-while-idle is unpinned, while UDP silence is pinned three times; M21 lives in that
  gap.
- Reach: default. Confidence: sure.
- Lenses: `th:8`, `sib:11a`; also listed in `con:C16`.

### M100. Fast failure on a closed Unbound port and the "one fresh try, nothing else" retry rule are unasserted
- Where: `proxy:608-610` (`error_received`), `:657` (`if not reused`); `T/test_hostile.py:279`.
- Scenario / consequence: mutants ignoring `error_received`, retrying a fresh connection too, or trying three
  times all pass (the dead-upstream tests only wait up to the watchdog; the test asserts two connections, which
  more retries also give). Shipped: during an Unbound restart each UDP query waits the full timeout and holds a
  slot; a dead Unbound costs a TCP client two or three timeouts.
- Reach: supported. Confidence: sure.
- Lenses: `th:16`; "refused upstream" also listed as untested in `con:C16`.

### M101. The test for "a TCP client that stops reading loses its connection" fakes `drain`, has no assertion, and runs for plain TCP only
- Where: `T/test_hostile.py:209-237`.
- Scenario / consequence: `StreamWriter.drain` is replaced with a sleep after the reply was fully written, so the
  write buffer is empty when the server closes and the real close with pending data (M2) is never exercised, for
  either transport. No test uses the real caps (512, 128) or counts descriptors. The file's own claim ("must cost
  bounded time and descriptors") is not what it measures. (The no-assertion/watchdog-as-oracle aspect is M128.)
- Reach: default (`res:C17`). Confidence: sure by reading.
- Lenses: `res:C17`, `sib:11b`.

### M102. Nothing asserts that the DoT port has no UDP socket
- Where: `proxy:733` (`bind_all(listen, dot.port, udp=False)`).
- Scenario / consequence: mutant `udp=True` passes: the proxy would serve plain unencrypted DNS over UDP on port
  853 of every listen address.
- Reach: supported. Confidence: sure.
- Lenses: `th:11`.

### M103. The observer's non-blocking send is unasserted
- Where: `P/pfb_upstream_observer.py:51` (`setblocking(False)`); `T/test_upstream_observer.py:122` (missing or
  stale socket only, never a full one).
- Scenario / consequence: mutant leaving the socket blocking passes, including the real-Unbound tests. Shipped:
  when the proxy is alive but not reading, each `sendto` inside Unbound's worker thread waits and Unbound stops
  answering: all DNS stalls.
- Reach: default. Confidence: sure (whether a blocking send to a full Unix datagram socket waits on FreeBSD rests
  on memory; on Linux it does).
- Lenses: `th:18`.

### M104. Both failure paths of the observer's `init_standard` are untested, including the return value
- Where: `P/pfb_upstream_observer.py:52-57`.
- Scenario / consequence: mutants returning `False` after the warning (no socket; registration refused), or
  removing the registration warning, pass. An observer that returns `False` makes Unbound refuse to load the
  python module and not start: no DNS at all in proxy mode with forwarding.
- Reach: latent. Confidence: sure.
- Lenses: `th:19`.

### M105. `boot()` has no failure test
- Where: `proxy:121-126`.
- Scenario / consequence: mutants replacing the `RuntimeError` for a false `init_standard()` with `pass`, or
  removing either restore (uninstall, `sys.stderr`), pass. A module that reports failed initialisation would be
  served anyway.
- Reach: latent. Confidence: sure.
- Lenses: `th:22`.

### M106. Neither holding nor releasing the per-query task reference is asserted
- Where: `proxy:462` (`_tasks.add`), `:466` (`_tasks.discard`).
- Scenario / consequence: never discarded: the set grows one task per UDP query for the life of the daemon. Never
  added: asyncio keeps only a weak reference, so an in-flight UDP query can be garbage-collected with no answer.
  Both mutants pass.
- Reach: default. Confidence: sure.
- Lenses: `th:3`.

### M107. The default `--timeout` (5 s) and its delivery from the CLI to `Frontend` are unasserted
- Where: `proxy:302`, `:678`, `:741`; `test_cli_defaults_match_the_documented_contract`.
- Scenario / consequence: mutants (CLI default 50; `Frontend` default 50; `serve()` not passing `args.timeout`)
  pass. The rc script passes no `--timeout`, so the default is the production value; at 50 s the 512 cap is
  reached at about 10 q/s.
- Reach: default. Confidence: sure.
- Lenses: `th:9`.

### M108. The documented limits `MAX_UDP_INFLIGHT = 512` and `MAX_TCP_CLIENTS = 128` are unasserted
- Where: `proxy:89-90`; cap tests pass their own small values; the two timeouts next to them do have value tests
  (`T/test_connection_limits.py:245`, `:356`).
- Scenario / consequence: mutants 5120 and 1280 pass.
- Reach: default. Confidence: sure.
- Lenses: `th:10`.

### M109. The record cap is tested through `arcount` only
- Where: `proxy:339`; `T/test_hostile.py:116`.
- Scenario / consequence: mutants `arcount > 8`, the sum without `ancount`, the sum without `nscount` pass. A
  query with thousands of answer or authority records would be parsed in full instead of the header-only FORMERR.
- Reach: hostile. Confidence: sure.
- Lenses: `th:15`.

### M110. "NXDOMAIN stays in the reply flags" and the rcode given to the reply callback are unasserted
- Where: `proxy:368` (`base_rcode`), `:412`; `module:3569`.
- Scenario / consequence: mutants mapping NXDOMAIN into `return_rcode` too, or always giving the callback rcode
  0, pass. No test sends an NXDOMAIN from Unbound through module mode and reads the log. Every NXDOMAIN reply would
  be logged, and seen by the module's post-resolution pass, differently from inside Unbound.
- Reach: default. Confidence: sure.
- Lenses: `th:13`.

### M111. Header bits and sections of proxy-built replies are only partly pinned
- Where: `proxy:252` (`_error`), `:258-259` (`_answer`).
- Scenario / consequence: not pinned: RA and the EDNS echo on error replies, CD on both, AA on answers,
  `msg.additional` on answers; each of the five removal mutants passes. A SERVFAIL/FORMERR without OPT to an EDNS
  client (stubs fall back to non-EDNS), CD not echoed, AA lost, module additional records dropped.
- Reach: default. Confidence: sure.
- Lenses: `th:12`.

### M112. Three error-log lines are unasserted
- Where: `proxy:378` (module exception traceback), `:395` ("MODULE_RESTART_NEXT without a planted CNAME
  referral"), `:468` ("query task failed"); `T/test_connection_limits.py:437` only mentions it in a comment.
- Scenario / consequence: each log-call removal passes; tests assert the SERVFAIL only; nothing forces a task
  exception at all. The module crashes on a query and `dns_proxy.log` says nothing.
- Reach: supported. Confidence: sure.
- Lenses: `th:14`.

### M113. Chase details are unasserted
- Where: `proxy:394-401`.
- Scenario / consequence: mutants pass for: a `WireError` from the chase reply swallowed and treated as "no
  address" (comment says SERVFAIL), the `rtype != CNAME` guard removed, chase id fixed to 0, class not passed,
  flags 0, the planted authority kept. A garbage chase reply would be answered with the baked address; a
  predictable chase id; a non-IN query chased as IN.
- Reach: supported. Confidence: sure.
- Lenses: `th:17`.

### M114. The observer's "warn once" is asserted with a single call; the `reply_list is None` branch is unreached
- Where: `P/pfb_upstream_observer.py:95-99`, `:85`; `T/test_upstream_observer.py:134-144`.
- Scenario / consequence: mutants (`_warned` never set; the `None` guard removed) pass. Unbound's log would get
  one warning per upstream response; a response to an internal query (prefetch, key fetch) would raise inside the
  callback.
- Reach: default. Confidence: sure.
- Lenses: `th:20`.

### M115. Report validation tests pass whether or not the proxy rejects the report
- Where: `proxy:275` (empty qname), `:283` (option code check), `:288` (`qtype`); `T/test_upstream_observer.py:268`.
- Scenario / consequence: the assertion is "no upstream block logged, the next good one logged"; for a malformed
  report that is not itself a block this holds either way. Mutants (option-code check removed; empty qname
  accepted; report qtype replaced by A) pass. An upstream block of an AAAA or HTTPS query could be logged as `A`.
- Reach: supported. Confidence: sure.
- Lenses: `th:21`.

### M116. Cleanup is asserted for the observer socket file only; the TCP-binds-UDP-fails branch is unpinned
- Where: `proxy:197`, `:216-222`, `:454`, `:487-503`, `:738-739`; `T/test_listen_errors.py:38-43`, `:99-106`,
  `:137`.
- Scenario / consequence: eleven removal mutants pass (closing servers, client connections, UDP transports, the
  observer transport, cancelling in-flight tasks, closing sockets after a failed `bind()` or failed start, the UDP
  socket in `Listener.close()`); asyncio and process exit hide them. Every unbindable address in the tests fails
  at the TCP bind (TCP occupant only), so a regression that leaks the TCP socket or serves TCP alone when UDP
  fails ships; the DoT bind-error test is not run over the same `UNBINDABLE` cases. A stop that does not cancel
  in-flight queries delays SIGTERM handling by up to the timeout.
- Reach: supported (`th:23`), default (`cvc:C16`). Confidence: sure (`th:23`, `sib:11f`), likely (`cvc:C16`).
- Lenses: `th:23`, `sib:11f`, `cvc:C16` (part).

### M117. What the module is shown about a reply is pinned for single-record rrsets only
- Where: `P/unbound_shim.py:196-227` (`_build_rrsets`), `:50-51` (`_PKT_WIRE`), `:181`.
- Scenario / consequence: twelve mutants pass, also against a real Unbound, including "every record is its own
  rrset" and "no `rr_ttl` list". Unasserted: grouping several records, order inside an rrset, `rr_ttl`, the
  case-insensitive owner key, class in the key, per-section reset, CD cleared by `from_message`, the RD/TC/CD/AD
  bits of `DNSMessage`, `qname_list` raising on a non-UTF-8 label. The module's CNAME validation and reply logging
  read these.
- Reach: supported. Confidence: sure.
- Lenses: `th:24`.

### M118. Codec behaviours unasserted (29 surviving mutants)
- Where: `P/dnswire.py:35-57`, `:61-73`, `:116`, `:134-139`, `:151-165`.
- Scenario / consequence: rdata layouts of NS, PTR, MB/MG/MR, MD/MF, MINFO (only CNAME, MX, SOA tested);
  backslash escaping and printable-range bounds (space, DEL); `\DDD` validation and a dangling escape; the
  255-octet boundary (256 and 257 behave alike); the exact hop limit (100 to 199 passes); type names PTR, MX, ANY,
  SVCB, HTTPS; the 4-bit rcode mask. A PTR/NS record with a compressed name would keep a dangling pointer; a name
  with a backslash or space round-trips to a different name; `TYPE65` for HTTPS; an rcode of 8+ read as another.
- Reach: supported. Confidence: sure.
- Lenses: `th:25`.

### M119. The re-arm of the overload line is pinned for TCP/DoT (full drain only), not for UDP
- Where: `proxy:553-554`, `:587-588`; `T/test_connection_limits.py:221` vs `T/test_hostile.py:146`.
- Scenario / consequence: `udp_overloaded = False` can be deleted with the suite green; resetting
  `tcp_overloaded` while clients remain, and never or always resetting `udp_overloaded`, pass (`th:§2`).
- Reach: n/a (tests). Confidence: sure by reading.
- Lenses: `sib:11c`, `th:§2` (bullet).

### M120. Concurrent bypassed/filtered clients and upstream-block attribution are parametrised over `udp` and `tcp`, not `dot`
- Where: `T/test_integration_unbound.py:452`, `:593`.
- Reach: n/a (tests). Confidence: sure by reading.
- Lenses: `sib:11e`.

### M121. Without a module the cap is pinned for plain TCP and UDP, not DoT; idle timeout and handshake deadline are not pinned at all in that mode
- Where: `T/test_no_module.py:175`.
- Reach: n/a (tests). Confidence: sure by reading (shared code today).
- Lenses: `sib:11g`.

### M122. No test forces the remaining overlaps the code depends on
- Where: `T/` generally; `T/test_connection_limits.py:338-349`.
- Scenario / consequence: untested: two queries pipelined on one TCP/DoT connection (M46); `stop()` with a TCP
  query in flight (M52); a snapshot swap or control command between a query's `NEW` and `MODDONE` passes; `deinit`
  time with the kqueue waiter (M19, not reachable on Linux). The slot order at `:338-349` rests on asyncio
  accepting and starting handlers in connection order (comment at `:342`): assumed, not forced.
- Reach: default (test integrity). Confidence: sure that the cases are absent or timed.
- Lenses: `con:C16` (part; its other items are in M99, M100, M133, M134).

### M123. Two tests have no assertion
- Where: `T/test_unbound_shim.py:151-152`, `:180-181` (`test_firing_a_kind_nobody_registered_is_a_no_op`,
  `test_firing_query_response_with_nobody_registered_is_a_no_op`).
- Scenario / consequence: they fail only if the call raises; "no-op" (nothing logged, registry unchanged, nothing
  called) is not asserted. Rule principle 3: a test must validate, not merely execute.
- Reach: default. Confidence: suspicion.
- Lenses: `pr:11`.

### M124. A test name says the block answer "clears rd"; the code copies RD from the query
- Where: `T/test_frontend_e2e.py:95-99`; `proxy:258`.
- Scenario / consequence: the test only sends `rd=False`; RD set is never asserted to be echoed in a block answer.
  A wrong statement about behaviour in the test name.
- Reach: default. Confidence: sure.
- Lenses: `cvc:C15`.

### M125. Further unpinned behaviours with no defect named (test-honesty section 2, one line each)
- Where / what: `proxy:181`, `:689-692` (`parse_hostport` accepts port 0, 65536, empty host; `--upstream`
  validation unasserted); `:725` (default listen `127.0.0.1`); `:750-751` (the `(DoT)` tag and `upstream` part of
  the "listening on" line; `T/test_dot.py:346` asserts the tag's absence and nothing asserts its presence, so that
  assertion cannot fail if the tag is never printed); `:756` (SIGINT handler); `:213` (`backlog=100`); `:381`
  (keeping `return_msg` when not FINISHED); `:544`, `:583` (a dropped packet asserted at `resolve()` level only);
  `:605` (`result.done()` guard); `:273` (on Python 3.13 `b"[" * 5000` raises `JSONDecodeError`, so the
  `RecursionError` branch is untested there); `P/dnswire.py:123` (default EDNS size 1232); `:340-380` (text-RR edge
  validation); `:120` (`Message.opcode` used by one test only); `P/unbound_shim.py` (`install()` twice,
  `uninstall()` keeping callbacks, `abspath`, `flush=True`, `qclass_str`, the `rr_name` check and class in
  `set_return_msg`, fallback question order, negative rrset indices); `P/pfb_upstream_observer.py` (`deinit`,
  `inform_super` return, `int(opt.code)`, the separate `OSError` branch); `P/pfsense_dot.py` (whitespace in base64,
  `O_EXCL`, `minimum_version`: no test asserts a TLS 1.1 client is refused); `T/test_proxyv2.py:38-39` (the loop
  asserts the test's own constants).
- Reach / confidence: gaps observed by mutation; no consequence named by the lens.
- Lenses: `th:§2` (bullets not already cited in M45, M75, M119).

---

## Test soundness

### M126. Root test runs import `pfb_unbound.py` as root from a `0777` directory under the system temp dir
- Where: `T/test_privilege_drop.py:180-193`, `:206-214` (`_module_dir_for_any_user()`).
- Scenario / consequence: the directory is made in `/tmp`, set to 0777 with no sticky bit, then the module is
  copied in and a child started as root imports it (in the `[root]` case it stays root). A local user on a shared
  CI or development host replaces the file between copy and import (rename is allowed): code execution as root.
- Reach: hostile. Confidence: likely (`ts:C12`), suspicion (`pr:17`); outside both lenses.
- Lenses: `pr:17`, `ts:C12`.
- Settle: `chown` to the target user with mode 0700 instead.

### M127. The hang guard raises `TimeoutError` (an `OSError`) one-shot; the code under test and asyncio can swallow it
- Where: `T/hang_guard.py:18-27`; swallow sites `proxy:541`, `:547`, `:626`, `:655`;
  `T/test_privilege_drop.py:173`; `T/test_connection_limits.py:101`.
- Scenario / consequence: the alarm fires while a task or callback runs, or inside one of the `except OSError` /
  `except (TimeoutError, OSError)` regions: asyncio stores or logs it, or the handler takes it for a network
  timeout; the one-shot `ITIMER_REAL` is spent and the hung test stalls the run until the CI job limit, or fails
  with a wrong message ("the server left the connection open"). The self-test covers a plain busy loop only.
- Reach: latent. Confidence: likely (`ts:C13`), suspicion (`ext:14`, `fp:C18`, `ll:C16`).
- Lenses: `ext:14`, `fp:C18`, `ll:C16`, `ts:C13`.
- Settle: a `BaseException` subclass, or `faulthandler`/`os._exit` after a grace period; see also M170.

### M128. The watchdog is the oracle and does not report `STUCK/ENVIRONMENT`
- Where: `T/test_hostile.py:209-237`; `T/hang_guard.py:19-31`; `T/frontend_helpers.py:26`, `:247-272`, `:324-345`;
  also `T/test_connection_limits.py:204`, `:238`, `:262`, `T/test_hostile.py:165` (waits with no deadline of their
  own).
- Scenario / consequence: (a) `test_a_tcp_client_that_stops_reading_loses_its_connection` has no assertion; a
  regression shows only as a bare `TimeoutError` after 10 s although `WATCHDOG` is documented "never asserted on".
  (b) `hang_guard` gives no `STUCK`/`ENVIRONMENT` label, reaps nothing, and raised inside a `finally` aborts the
  reaping. (c) `udp_exchange`, `tcp_exchange`, `udp_concurrent`, `tcp_concurrent`, `dot_exchange` raise a bare
  `TimeoutError`; `running_proxy` reports a killed child as "the proxy never listened". A stuck environment and a
  product regression are indistinguishable in CI output. The wanted pattern exists elsewhere in the PR
  (`LogFeed.wait_for`, `_serve`, `_until_closed`).
- Reach: default. Confidence: likely.
- Lenses: `pr:7`; unbounded-wait bullet of `ts:C19`.

### M129. The default unit suite depends on an unpinned Docker image and unpinned apt packages
- Where: `T/test_integration_unbound.py:43-49`, `:173-180`, `:504`; `T/test_unbound_clause_shape.py:20`, `:80-88`;
  `pyproject.toml:102`.
- Scenario / consequence: `FROM debian:trixie-slim` plus `apt-get install unbound python3-unbound`, no digest or
  version, fixed tag rebuilt only when absent; missing Docker "is a FAILURE, never a skip". (a) A developer host
  keeps a months-old image, CI builds today's. (b) `:504` pins 36 signature expectations "observed inside the same
  Unbound 1.26.1"; the image built on the review host reports 1.26.2 and the PR body's live evidence names 1.24.2.
  (c) The gating unit job pulls from Docker Hub and a Debian mirror at test time; a plain `uv run pytest` without a
  Docker daemon or network goes red. (d) Module-scoped fixtures are per xdist worker: N workers run N concurrent
  `docker build -t` of one tag and up to 2N Unbound containers on the host network. Verdicts differ between
  machines and dates with no diff. Rule: `testing.md` `--locked` gate; "pinned tools".
- Reach: default. Confidence: likely.
- Lenses: `pr:10`, `ts:C4`, `cln:§3b`.
- Settle: decide whether these belong in the default run; pin image by digest and packages by version;
  `docker run IMAGE unbound -V` on two hosts.

### M130. The clause-shape tests build the Docker image inside the test body, under the 60 s per-test alarm
- Where: `T/test_unbound_clause_shape.py:80-91` (called at `:121`, `:130`); `T/hang_guard.py:18-31`.
- Scenario / consequence: `BUILD_TIMEOUT = 900` s vs the 60 s alarm. On a cold cache (every fresh CI run), under
  `-n auto` a worker reaches a clause-shape test before another worker's module fixture finished building,
  `docker image inspect` fails, it starts its own build and SIGALRM fires: `TimeoutError: test exceeded 60 s:
  hung?` for a test that did not hang.
- Reach: default. Confidence: likely (mechanism certain; depends on network speed and xdist scheduling).
- Lenses: `ts:C3`.
- Settle: cold-cache run of this file alone.

### M131. `SLOW = 0.05` s wall-clock ceilings are used as assertions
- Where: `T/test_hostile.py:38`, `:79-81`, `:90-93`, `:109-113`.
- Scenario / consequence: `assert time.perf_counter() - started < SLOW` over single calls (also timing a
  `Frontend` construction and an `operate` pass), under `-n auto` on a runner that also builds Docker images: one
  50 ms preemption or GC pause fails a correct build. Rule (`testing.md`): duration never an assertion. Counting
  hops/parsed records or a CPU-time clock would not vary.
- Reach: default. Confidence: sure (rule breach), likely (flake).
- Lenses: `pr:2`, `ts:C8`.

### M132. Timeout semantics are tested with real, shortened clocks that are also the window for unrelated steps
- Where: `T/test_connection_limits.py:253-263`, `:319`, `:363`; `T/test_hostile.py:155-167`, `:210-230`, `:363`;
  `T/test_frontend_e2e.py:459`.
- Scenario / consequence: `TLS_HANDSHAKE_TIMEOUT` patched to 0.2/0.5 s, `TCP_IDLE_TIMEOUT` 0.2, `Frontend(...,
  timeout=0.3/0.05)`. (a) The over-cap client's connect and TLS handshake must finish within 0.2 s of the silent
  client taking the slot, else it is served and the test fails; `:363`/`:372` need a real handshake inside 0.2 s.
  (b) The stops-reading test's query must arrive within 0.2 s. (c) The UDP in-flight test must read ten datagrams
  within 0.3 s (also M133). (d) `_asked_over_udp`: the genuine reply must be handled within 0.3 s. Load-dependent
  red runs. Rule: test timeout semantics with controlled clocks/events.
- Reach: default. Confidence: likely.
- Lenses: `pr:6`, `ts:C9`.

### M133. Fixed 0.3 s sleep before an absence assertion, and an unbounded poll
- Where: `T/test_hostile.py:146-176` (`:165-167`).
- Scenario / consequence: `while len(collector.replies) < 4: await asyncio.sleep(0.01)` then `sleep(0.3)  # the
  dropped six must not trickle in late`, then `answered == 4`. The 0.3 s equals the frontend timeout, so a wrongly
  accepted fifth query can answer just after the sleep and pass; a stalled runner frees a slot and forwards a
  fifth (false red). The poll has no deadline of its own. `T/test_no_module.py:201-218` shows the barrier form for
  the same behaviour. Rules: absence only after a completion/drain barrier; no fixed sleeps as coordination.
- Reach: default. Confidence: sure (rule breach).
- Lenses: `pr:3`, `con:C16` (part), `ts:C9` (part c).

### M134. `sleep(0.1)  # let the upstream's close arrive` decides which branch the test exercises
- Where: `T/test_hostile.py:292`.
- Scenario / consequence: on a slow host the FIN has not arrived, so the second query takes the other branch of
  `_TcpUpstream.__call__` (write succeeds, read fails) than the test name pins; both end in the retry, so the test
  passes either way and pins neither. The fake upstream could signal its close with an event.
- Reach: default. Confidence: sure (rule breach).
- Lenses: `pr:4`, `con:C16` (part).

### M135. The concurrent-clients test (issue #3508) coordinates by a fixed 0.3 s delay and never asserts the queries overlapped
- Where: `T/test_integration_unbound.py:218-227`, `:451-481`; `T/frontend_helpers.py:131-161`.
- Scenario / consequence: `AUTHORITATIVE_DELAY = 0.3`; `FakeAuthoritative` holds each reply on a
  `threading.Timer`. If the second client's query reaches Unbound after the first is answered (slow runner; the
  TCP variant opens connections one after the other), every assertion still passes without exercising the
  concurrent case; "the bypassed client was never blocked" is a negative assertion with no fixture that can fail
  it. Rule (`lang-python.md`): no fixed-time waits to coordinate concurrency.
- Reach: default. Confidence: sure (rule breach), likely (weak test).
- Lenses: `pr:5`.

### M136. Counts and timing depend on Unbound's retransmission
- Where: `T/test_integration_unbound.py:218`, `:622-634`; `T/frontend_helpers.py:157-159`.
- Scenario / consequence: `AUTHORITATIVE_DELAY = 0.3` is close to Unbound's first retransmit timer for an unknown
  server (376 ms, from memory); `(fetched, asked_upstream()) == (1, 1)` assumes exactly one send. A fake-
  authoritative delay of about 80 ms (delay case) or 376 ms (no-delay case) under load makes `asked_upstream()` 2.
  Observed: `test_each_upstream_signature...` failed 3 times in about 150 parallel runs on mutants that cannot
  affect it, passing alone (`th:§4b`).
- Reach: default. Confidence: suspicion (`ts:C10`); the flake itself was observed (`th:§4b`: sure).
- Lenses: `ts:C10`, `th:§4b` (part).
- Settle: read Unbound's `infra-cache` defaults for the image's version.

### M137. `free_port` probes TCP port 0, closes it and returns the number
- Where: `T/dot_helpers.py:23-26`; `T/test_integration_unbound.py:149-152` (second copy); uses at `:183`, `:360`,
  `:419`, `T/test_dot.py:222`, `T/test_privilege_drop.py:59`, `:213`, `:260`, `T/test_no_module.py:311`.
- Scenario / consequence: the port is reserved for nobody afterwards and UDP was never probed; under `-n auto`
  another worker can take it. Lost race on Unbound's port: the module fixture fails for that worker. On `tlsport`:
  DoT is skipped with a warning and the test dies on `[plain, dot] = ...`. A "dead upstream" that is alive: the
  query plus PROXYv2 header goes to another test's UDP socket (M139) and this test waits 5 s inside a 10 s
  watchdog.
- Reach: default. Confidence: likely (low frequency per call, many calls per run).
- Lenses: `ts:C5`.

### M138. A port number obtained for TCP is assumed free for UDP (and on another address)
- Where: `T/frontend_helpers.py:190-194` (`FakeProxyUpstream.__aenter__`); `T/test_listen_errors.py:37-41`
  (`busy_port`), `:144-149`; product `proxy:213-219` when tests pass port 0 (every `serve_plain`).
- Scenario / consequence: another xdist worker (or Unbound's outgoing sockets in a host-network container) holds
  UDP port N on loopback: `OSError: Address already in use` from the stand-in (and the TCP server started just
  before is never closed), `ListenError` from `_bind_strict`, or `bound == [("127.0.0.1", busy_port)]` fails.
  `busy_port`'s docstring says "nothing at 127.0.0.1", which nothing establishes. About 53 call sites. Observed:
  the `busy_port` tests failed 3 times in about 150 parallel runs, passing alone (`th:§4b`).
- Reach: default. Confidence: likely; the flake was observed (`th:§4b`: sure).
- Lenses: `ts:C6`, `th:§4b` (part).

### M139. `FakeAuthoritative`'s serving thread has no error handling: one stray datagram kills it for the rest of the module
- Where: `T/frontend_helpers.py:146-161`, `:115`.
- Scenario / consequence: any datagram `FakeUnbound.answer` cannot parse (or with no question) raises in the
  thread and ends it (the "dead upstream" of M137, a late reply, a port scan). The fixture is module-scoped: every
  later test fails at a 10 s watchdog with "no log line containing ..." and the real cause is one thread traceback
  on the worker's stderr.
- Reach: latent. Confidence: likely.
- Lenses: `ts:C7`.

### M140. `running_proxy`'s 10 s kill timer stays armed for the whole test body; the child's stderr is not read after the "listening" line
- Where: `T/frontend_helpers.py:327-349`; copies at `T/test_privilege_drop.py:215`, `T/test_dot.py:318`.
- Scenario / consequence: the `threading.Timer(WATCHDOG, child.kill)` is cancelled only in `finally` after the
  `yield`. A test whose start plus body exceeds 10 s gets its proxy killed mid-test and fails on `child.wait() ==
  0` (`assert -9 == 0`) or a connection error, which reads as a product failure. The docstring says the watchdog
  is for a proxy "that never says it listens". A child that logs more than the pipe buffer blocks.
- Reach: supported (slow CI). Confidence: likely.
- Lenses: `ll:C15`; first bullet of `ts:C19`.

### M141. The stand-in's empty datagram is never sent on Python 3.11
- Where: `T/test_hostile.py:343-346`, used at `:379`, `:391`.
- Scenario / consequence: asyncio 3.11's `_SelectorDatagramTransport.sendto` returns at once for empty data
  (`if not data: return`; read in 3.11.15; changed in 3.13). `test_only_upstream_replies_that_are_not_for_this_
  query_give_servfail_after_the_timeout[empty]` therefore tests "upstream is silent", and the `b""` element of the
  "under 2 bytes" test is absent. A proxy that mishandles a zero-length upstream datagram still passes; the
  verdict changes meaning on 3.13+.
- Reach: default. Confidence: sure.
- Lenses: `ts:C2`.

### M142. The root-only tests run the proxy with whichever interpreter the target user can execute
- Where: `T/test_privilege_drop.py:161-177` (`_interpreter_for`).
- Scenario / consequence: `sys.executable`, else `python3` on PATH, else `/usr/bin/python3`. With the project
  interpreter under `/root` (uv's default), `[nobody]` exercises the proxy and `pfb_unbound.py` under another
  Python (3.13 on the review host) than the suite and the appliance (3.11); `[root]` uses 3.11. The `except
  OSError: continue` at `:173` also absorbs the hang alarm (M127).
- Reach: supported. Confidence: sure.
- Lenses: `ts:C11`.

### M143. Unbound containers can be left running on the host network
- Where: `T/test_integration_unbound.py:188-203`; `T/test_unbound_clause_shape.py:92-105`.
- Scenario / consequence: started detached with `--rm` under a random name, removed only in a `finally`;
  `LogTail(name)` (`:196`, `:99`) is outside the `try`; nothing sweeps earlier leftovers. A killed xdist worker
  (Ctrl-C, CI cancel, OOM), `docker logs` failing to start, or `_docker("run")` hitting its 120 s timeout after
  the daemon created the container (then `authoritative.close()` is skipped too) leaves one or two containers per
  worker per aborted run.
- Reach: supported. Confidence: likely (whether xdist workers run module teardown on interrupt not checked).
- Lenses: `ts:C14`.

### M144. Host properties the tests need and neither check nor state
- Where: `T/test_integration_unbound.py:168-170`, `:190`, `:237`; `T/test_upstream_observer.py:328`, `:344`, `:362`;
  `T/test_unbound_clause_shape.py:94`; `T/test_listen_errors.py:100-103`; sources `127.0.0.5/6/7/9`.
- Scenario / consequence: rootful Docker on Linux with a real host network; container root able to open a 0700
  pytest directory and a 0600 socket owned by the test user (fails with userns-remap; SELinux needs `:z`); AF_UNIX
  paths under 108 bytes; IPv6 in the kernel; `ip_nonlocal_bind = 0` (203.0.113.9 must be unbindable); the whole
  127/8 local. A long `TMPDIR`/`--basetemp`, rootless Docker or `ip_nonlocal_bind=1` gives failures whose messages
  do not name the host property.
- Reach: supported. Confidence: likely (mechanisms read; none reproduced).
- Lenses: `ts:C15`.

### M145. `FakeUnbound.answer` gives NODATA/NXDOMAIN without an SOA and without echoing OPT
- Where: `T/frontend_helpers.py:112-122`; used at `T/test_integration_unbound.py:66-67`, `:332-350`.
- Scenario / consequence: real Unbound may treat a NODATA with no SOA as a broken answer and return SERVFAIL
  after retries, so `test_safesearch_target_without_an_address_...[target-has-no-data]` may exercise "target fails",
  not "target has no data"; it passes either way because the chase only looks at answers.
- Reach: supported. Confidence: suspicion.
- Lenses: `ts:C16`.
- Settle: log the rcode Unbound returns for `nodata-target.example.`.

### M146. A test asserting "no record has `exc_info`" fails under asyncio debug mode
- Where: `T/test_connection_limits.py:381-409`.
- Scenario / consequence: with `-X dev`, `PYTHONDEVMODE=1` or `PYTHONASYNCIODEBUG=1`, `SSLProtocol._fatal_error`
  logs every failed handshake at DEBUG with `exc_info=True` (read in 3.11.15) and the test sets caplog to DEBUG.
- Reach: latent. Confidence: likely.
- Lenses: `ts:C17`.

### M147. `boot()` changes process-global logging and `shutdown()` does not undo it; the conftest prepends `dns_proxy/` to `sys.path` for the session
- Where: `proxy:104-108` (`ensure_stderr_sink`), `:114-135`; `T/conftest.py:16`, `:40-52`.
- Scenario / consequence: on a CI host without `/var/log/pfblockerng` (or with `-p no:logging`), the first
  `booted` test installs a root `StreamHandler` for the rest of that xdist worker, which later runs unrelated
  `pfb_unbound` tests: `basicConfig` becomes a no-op, extra stderr output, order-dependent behaviour. No failing
  test identified.
- Reach: latent. Confidence: suspicion.
- Lenses: `ii:C9`; `-p no:logging` bullet of `ts:C19`.

### M148. `uninstall()` restores `pfb_unbound` only; modules it imported stay cached under their bare names
- Where: `P/unbound_shim.py:437-481`; `T/conftest.py:36-48`; `T/test_frontend_e2e.py:475-504`.
- Scenario / consequence: a second `install()` with a different `module_dir` in one process (every `booted`
  test) gets the first directory's `pfb_dnsbl_regex_rules`, module-level state included. Tests are order-dependent
  in principle (today both names are symlinks to the same shipped file). Production boots once. The cwd is
  deliberately not restored (`unbound_shim.py:464`).
- Reach: latent. Confidence: likely.
- Lenses: `st:C8`.

### M149. `ALLOWED_CLIENT` is the same address as `BYPASSED_CLIENT` (`127.0.0.5`)
- Where: `T/test_integration_unbound.py:50-51`; `T/frontend_constants.py:49-50`.
- Scenario / consequence: a test combining the Group Policy fixture with the access-control clients could pass
  for the wrong reason. Not traced.
- Reach / confidence: not stated (outside-lens note).
- Lenses: `cln:§3a` (the double naming is also in `cln:C15`).

### M150. Further test-code faults with no wrong verdict named (test-soundness C19, one line each)
- `T/dot_helpers.py:38-45`: `check=True, capture_output=True` drops openssl's stderr.
- Clean-up missing on paths that already fail: `T/frontend_helpers.py:300-303`,
  `T/test_integration_unbound.py:235-238`, `T/test_no_module.py:180`, `T/test_connection_limits.py:239`
  (`frontend.stop()` not in a `finally`), `T/test_privilege_drop.py:211-214`.
- `T/test_hostile.py:245`: the nested pytest replaces `PYTHONPATH` and inherits `PYTEST_ADDOPTS`.
- `T/test_unbound_shim.py:334`: `module.CWD == str(tmp_path)` fails when `--basetemp` goes through a symlink.
- `T/test_upstream_observer.py:99`: `shim.callbacks == {}` reads a process-wide dict.
- `T/test_integration_unbound.py:188-199`: with `--rm`, a container that exits at once leaves no log.
- `T/test_unbound_clause_shape.py:70`: `_docker(...).stdout` used without checking the return code.
- `T/test_no_module.py:203`: any `log_warn` sets the `dropped` barrier, not only the drop line.
- Reach / confidence: none given by the lens.
- Lenses: `ts:C19` (bullets not already cited in M128, M140, M147).

---

## Project rules

### M151. `pfb_upstream_observer.py` lacks `from __future__ import annotations` and type hints
- Where: `P/pfb_upstream_observer.py:24-26`, `:43`, `:47`, `:60`, `:66`, `:70`, `:80`.
- Scenario / consequence: rule (`lang-python.md`): target 3.11+, future import, type-hint new functions. Five
  functions carry no hints; nothing enforces it for `src/` (mypy gates `tests/` only). Side effect: `_sock:
  socket.socket | None = None` is evaluated at import inside Unbound's embedded Python and works only on 3.10+.
- Reach: default. Confidence: sure.
- Lenses: `pr:8`.

### M152. The pythonmod surface is declared twice (shim and stub), its constants three times; the drift guard is narrow
- Where: `P/unbound_shim.py:27-70`, `:372-422`; `stubs/python/unboundmodule.py:21-147`, `:330-408`;
  `module:66-110`; `T/test_unbound_shim.py:20-40`, `:57-71`; `P/dnswire.py:22-33`; `tests/conftest.py:16-19`.
- Scenario / consequence: rule (`lang-python.md`): injected Unbound symbols are "declared once in
  `stubs/python/unboundmodule.py` ... Add new injected symbol there". The shim re-declares every constant by value
  and injects names the stub's `__all__` lacks (`PKT_TC`, `PKT_CD`, `PKT_AD`, `module_env`, `module_qstate`,
  `query_info`, `reply_info`); the stub has `register_inplace_cb_edns_back_parsed_call`, which the shim lacks.
  `test_constants_carry_the_values_of_the_repo_stub` compares only names in the module's `TYPE_CHECKING` import,
  so `PKT_*`, some `MODULE_*` and `sec_status_*` values are unchecked (M79 slipped through). `RR_TYPE_*` /
  `RR_CLASS_IN` also duplicate `dnswire.TYPE_*` / `CLASS_IN`. If `pfb_unbound.py` starts using a stub-only name:
  suite green on the stub, `NameError` in the proxy.
- Reach: supported (`pr:9`), n/a (`cln:C9`). Confidence: likely.
- Lenses: `pr:9`, `cln:C9`.

### M153. Callback kinds and log levels are bare strings
- Where: `P/unbound_shim.py:74-107`, `:346-361`; `proxy:411-413`.
- Scenario / consequence: rule (`coding.md` ADR-28 item 1): `enum.Enum` / `typing.Literal` over strings. A typo
  such as `fire_reply_callback("reply_servfial", ...)` is a silent no-op (looked up with `.get`), so the module's
  SERVFAIL logging would vanish without an error.
- Reach: latent. Confidence: suspicion.
- Lenses: `pr:14`.

### M154. No Given/When/Then structure in any of the 19 test files
- Where: `T/*.py`; qualifying flows at `T/test_connection_limits.py:188-218`,
  `T/test_integration_unbound.py:451-481`, `:613-635`.
- Scenario / consequence: rule (`testing.md`): non-trivial behaviour gets Scenario / Given-When-Then structure;
  other suites in `tests/` use it.
- Reach: default. Confidence: suspicion.
- Lenses: `pr:13`.

### M155. "Normalize once" breaches
- Where: `P/dnswire.py:358-360`, `:372`, `:376`, `:378`, `:380`; `P/pfsense_dot.py:36`, `:40`, `:86`; `proxy:350`,
  `:362`, `:467-468`.
- Scenario / consequence: `int(ttl)` twice, `rtype.upper()` twice, `rest.strip()` in three lambdas; `_decode`
  strips twice; `int(port)` twice; `task.exception()` twice; the "no reply from Unbound" message built
  identically at `:350` and `:362` (also M164). Cosmetic cost.
- Reach: default. Confidence: sure (low).
- Lenses: `pr:15`.

### M156. `# noqa: BLE001` suppresses a rule the project does not run
- Where: `P/pfb_upstream_observer.py:95`; `[tool.ruff.lint] select = ["E", "F", "W", "I"]`.
- Reach: default. Confidence: sure (low).
- Lenses: `pr:16`.

---

## Cleanup

### M157. Four CLI options are always given their default or never given
- Where: `proxy:674-685`, `:690`, `:741`; `parse_hostport` `:179-183`; docstring `:9-17`.
- Scenario / consequence: `--timeout` never passed; `--upstream`, `--module-dir`, `--pfsense-config` always the
  default. `parse_hostport` strips brackets for an IPv6 upstream nothing passes and runs twice on the same string.
  Tests are their only varying callers. About 25 lines.
- Reach: n/a. Confidence: sure.
- Lenses: `cln:C2`.

### M158. `Frontend.__init__` parameters `max_udp_inflight`, `max_tcp_clients` and the `timeout` default exist only for tests
- Where: `proxy:302-304`, `:308-310`; test callers `T/test_hostile.py:155`, `T/test_no_module.py:178`, `:205`,
  `T/test_connection_limits.py:196-366`.
- Reach: n/a. Confidence: sure.
- Lenses: `cln:C3`.

### M159. `serve(stop=, on_ready=)` exist only for tests
- Where: `proxy:710-711`, `:717-718`, `:752-757`; six test callers.
- Reach: n/a. Confidence: sure.
- Lenses: `cln:C4`.

### M160. Undoing the install (`_Saved`, `uninstall()`, `_stderr_before_boot`, restores) has no production observer
- Where: `P/unbound_shim.py:424-434`, `:440-445`, `:457-459`, `:463-481`; `proxy:111`, `:116`, `:118`, `:123-126`,
  `:133-135`.
- Scenario / consequence: in production `shutdown()` runs in `serve()`'s `finally` and the process exits; only
  in-process tests observe the restored state. About 45 lines; `module.deinit()` stays.
- Reach: n/a. Confidence: likely (not checked whether `deinit()` or interpreter exit writes to `sys.stderr` after
  the logger replaced it).
- Lenses: `cln:C5`.

### M161. Names injected for the module that the module never references
- Where: `P/unbound_shim.py:44-45`, `:47`, `:49-51`, `:67`, `:70`, `:382-384`, `:388`, `:416`, `:419`; `proxy:258`.
- Scenario / consequence: `PKT_AA`, `PKT_AD`, `PKT_CD`, `PKT_TC`, `sec_status_bogus`, `sec_status_secure` have
  zero references in `pfb_unbound.py`; four of seven `_PKT_WIRE` rows can never be selected and the `(msg.rep.flags
  & dnswire.AA)` term in `_answer()` is always 0 for a module-built message.
- Reach: n/a. Confidence: sure (names), likely (AA term).
- Lenses: `cln:C6`.

### M162. Shim fields that nothing in production reads
- Where: `P/unbound_shim.py:72`, `:129`, `:131`, `:148-151`, `:159`, `:161`, `:163-165`, `:174-176`, `:187-189`,
  `:214-215`, `:224`, `:245`, `:261`, `:266-268`, `:294`, `:310`, `:322-323`, `:327`, `:329`.
- Scenario / consequence: `RRSetData.rrsig_count`, `rr_ttl`, `reply_info.ns_numrrsets`, `ar_numrrsets`,
  `rrset_count`, `authoritative`, `query_info.qname`, `qclass_str`, `module_qstate.query_flags`, `client_port`,
  `module_env.cfg`/`worker`, `DNSMessage.default_ttl`/`question`, the 16-slot `ExtState`, the non-`int` branch of
  `RRSets.__getitem__`; only `T/test_unbound_shim.py:198-303` reads them. About 30 lines.
- Reach: n/a. Confidence: sure (by grep; a computed `getattr` would escape it).
- Lenses: `cln:C7`.

### M163. Unused or twice-written pieces of the codec
- Where: `P/dnswire.py:31`, `:118-120`, `:123`; `proxy:86-87`, `:336-337`.
- Scenario / consequence: `Message.opcode` has no reader while `resolve()` recomputes it; `TYPE_SRV` unused;
  `make_opt(udp_size=)` passed only by tests; `resolve()` unpacks the header with its own `struct.unpack` beside
  `dnswire._HEADER`; `_TYPE_NAMES` repeats `TYPE_*` as bare numbers; RCODE constants live in two modules.
- Reach: n/a. Confidence: sure.
- Lenses: `cln:C8`.

### M164. Small duplicates inside the new production code
- Where: `proxy:348-352` vs `:360-363`; `:539-540`, `:545` vs `:651-654`; `P/dnswire.py:190` vs `:253`;
  `proxy:92-94` vs `P/pfb_upstream_observer.py:41`.
- Scenario / consequence: the "no reply" warning plus SERVFAIL twice; length-prefixed read/write twice; the
  label-encoding expression twice; the socket name as two constants (cannot be shared by import: the observer is
  staged alone into the chroot).
- Reach: n/a. Confidence: sure.
- Lenses: `cln:C10`.

### M165. Size and shape limits on the observer report guard a channel only the project's own observer writes to
- Where: `proxy:95-97`, `:263-287`; `T/test_upstream_observer.py:227-300`.
- Scenario / consequence: `MAX_REPORT_OPTIONS`, `MAX_REPORT_OPTION_HEX`, `MAX_REPORT_QNAME`, `_is_u16`, the
  `RecursionError` catch and the `MALFORMED` table (about 20 production and 75 test lines) would shrink to "parse
  or drop". May be deliberate hardening against a local process running as `unbound` (see M42).
- Reach: n/a. Confidence: suspicion.
- Lenses: `cln:C11`.
- Settle: the author names the writer they defend against.

### M166. Two handled scenarios that may not occur on the appliance
- Where: `proxy:163-176`; `:104-108`.
- Scenario / consequence: (a) `_unmapped()` and the family-mismatch branch of `proxy_endpoints()` handle
  IPv4-mapped peers and a dual-stack wildcard listener, while `bind()` gives each address its own family, TCP is
  v6-only and PHP passes concrete addresses (see M15, M68). (b) `ensure_stderr_sink()` handles an unwritable
  `/var/log/pfblockerng`, which the docstring says exists on pfSense.
- Reach: n/a. Confidence: suspicion.
- Lenses: `cln:C12`.
- Settle: read `pfb_dns_proxy_listen()` (`inc:3977`) for a wildcard and FreeBSD's `net.inet6.ip6.v6only` for the
  UDP socket; the directory's mode and owner after the drop.

### M167. Text and names left from the prototype and the unfixed state
- Where: `proxy:1`, `:18`, `:671`; `T/frontend_constants.py:13`; `T/test_integration_unbound.py:43`, `:188`;
  `T/test_hostile.py:38`; `P/unbound_shim.py:3`; file names `frontend_*.py`, class `Frontend`.
- Scenario / consequence: docstring and `argparse` description say "issue #3512" (the prototype; the change is
  #3515); `--no-module` described as "pfB-DNS with DNSBL off"; shipped directory named `PROTO_DIR`; "frontend"
  naming in test files, image and container prefix; `T/test_hostile.py:38` says "the bombs below cost the unfixed
  code seconds".
- Reach: n/a. Confidence: sure.
- Lenses: `cln:C13`.

### M168. Every option is documented three times
- Where: `proxy:9-19` vs `:672-687` vs `:713-722`.
- Scenario / consequence: module docstring, `argparse` help and `serve()`'s docstring; the copies already differ
  in wording.
- Reach: n/a. Confidence: sure.
- Lenses: `cln:C14`.

### M169. Test scaffolding is copied between files instead of living in the helper files the PR adds
- Where: `T/*`: `boot_without_log_files` six times; the `serve()` task harness six times; `VIP4` five times plus
  `DNSBL_VIP4`; `ZONE` three times; `_framed`, `_Collector`, `_hdr`, `_upstream_blocks` twice; `_resolve`,
  `_answers` three times; `_free_port` beside `dot_helpers.free_port`; `REPO` beside `REPO_ROOT`; the Docker
  probe/build/run sequence twice, with `T/test_unbound_clause_shape.py:20` importing the private `_docker` from
  another test module (so collecting it imports `test_integration_unbound` as a plain module);
  `dot_helpers.open_dot` repeats half of `dot_exchange`; `tcp_concurrent.read_reply` repeats `tcp_exchange`;
  `T/test_privilege_drop.py:214-243` and `T/test_dot.py:311-340` hand-copy `running_proxy`'s start/stop logic;
  `127.0.0.5`/`.6` carry two names each (M149).
- Scenario / consequence: roughly 150 to 200 lines.
- Reach: n/a. Confidence: sure (signatures and shown bodies compared, not every copy line by line).
- Lenses: `cln:C15`, `pr:§3a`, `pr:§3b`; "three copies of the start-up loop" in `ts:C19`.

### M170. A hand-written per-test alarm duplicates `pytest-timeout`, which the project already pins
- Where: `T/hang_guard.py` (31 lines); `T/conftest.py:15`; `T/test_hostile.py:244-258`; `pyproject.toml:78`, `:126`.
- Scenario / consequence: `pytest-timeout==2.4.0` is in the `smoke` dependency group with its marker registered;
  `hang_guard.py` reimplements it with `SIGALRM` and adds a subprocess self-test. About 50 lines. Its weaknesses
  are M127 and M128.
- Reach: n/a. Confidence: likely (the plugin is installed "in the smoke env only", so the author may have avoided
  the dependency on purpose).
- Lenses: `cln:C16`.

---

## Counts

- Raw candidates (numbered rows in the 15 lens candidate lists): **263**
  (cvc 18, cln 17, con 17, ext 18, fp 21, ii 12, ll 19, pr 17, res 19, sec 15, sib 14, st 16, th 25, ts 19, ui 16).
  `sib:11` is one row with seven sub-rows; `ts:C19` is one closing row with eleven one-liners.
- Not in the raw count, folded in or given their own entry: 36 unnumbered "outside my lens" notes and the 21
  bullets of test-honesty section 2.
- Distinct entries: **170** (M1-M170).
