# Merged candidates, run A (intermediate; run B not yet merged)

Nothing is judged or dropped here. Entries are ordered by what is lost if real, then reach, then number of reports.

Path legend: `P/` = `src/usr/local/pkg/pfblockerng/dns_proxy/`, `T/` = `tests/dns_proxy/`,
`INC` = `src/usr/local/pkg/pfblockerng/pfblockerng.inc`, `MOD` = `src/usr/local/pkg/pfblockerng/pfb_unbound.py`.
A composite candidate is listed under one entry only; "See also" names the other entries it touches.

## A1. A module that cannot boot ends the proxy; LAN DNS stays down in a relaunch loop
- Where: `P/pfb_dns_proxy.py:114-127`, `:736-740`, `:765-771`; `P/unbound_shim.py:449-453`
- What: `main()` handles only `DropError` and `ListenError`. A boot failure (`pfb_unbound.py` or its ini missing or unreadable by `unbound`, import error, `init_standard()` false or raising, `chdir` failing) is an uncaught exception: traceback, exit. There is no forward-only fallback, although DoT and observer failures degrade and keep serving, and `--no-module` shows the proxy can serve without the module. The reason is a raw traceback, not the documented `pfb_dns_proxy: <reason>` line.
- Scenario: `/var/unbound/pfb_unbound.py` missing or failing to initialise after an upgrade or partial sync, while the Resolver is moved off port 53. Ran `--module-dir /nonexistent`: `FileNotFoundError` traceback.
- Consequence: Unbound no longer listens on 53; the proxy binds, fails and exits every 5 s under `daemon -r -R 5`, appending a traceback each time. LAN DNS is fully down, not merely unfiltered. Queries queued in the bound sockets are lost at each attempt.
- Sources: A:failure-paths:C8 (supported; likely), A:sibling-parity:C12 (supported; sure), A:ui-behaviour:C12 (supported; sure)
- Cleanup: no

## A2. A DoT temp-file failure exits the whole proxy instead of turning DoT off
- Where: `P/pfsense_dot.py:100-110`; `P/pfb_dns_proxy.py:696-704`, `:765-771`
- What: `_dot_setup()` catches only `DotConfigError`. `server_context()` wraps only `load_cert_chain` in `except OSError`; `ssl.SSLContext()`, `tempfile.TemporaryDirectory()`, `os.open`, the PEM write and the directory cleanup raise plain `OSError` that nothing converts. The docstring (`pfb_dns_proxy.py:44-46`) and the PR body say a DoT configuration error keeps the plain listeners up.
- Scenario: `--dot` on and the temp directory full, read-only, missing, or `TMPDIR` unwritable. Ran with `tempfile.tempdir` at a missing directory: `_dot_setup` raised `FileNotFoundError` instead of returning `(None, None)`.
- Consequence: traceback before anything binds, exit, relaunch every 5 s; plain LAN DNS down for as long as the temp directory is unusable. `T/test_listen_errors.py:180` covers only two `DotConfigError` cases.
- Sources: A:claims-vs-code:C5 (supported; likely), A:failure-paths:C1 (supported; sure)
- Cleanup: no

## A3. The module answers before Unbound's access control sees the client
- Where: `P/pfb_dns_proxy.py:353-359`, `:380-382`; `INC:3977-4015`
- What: inside Unbound the module ran only for queries that passed `access-control`. In the proxy the module decides first for every query; Unbound's ACL applies only to queries the module defers (via the PROXYv2 source). No ACL exists in the proxy.
- Scenario: a host outside the Resolver's ACL (routed or VPN subnet, explicit `deny`/`refuse`, WAN with port 53 allowed in) sends `A blocked.example`. The proxy returns the sinkhole or NXDOMAIN; an unblocked name gets REFUSED or nothing from Unbound.
- Consequence: an excluded party can enumerate block-list membership, gets SafeSearch and block answers, writes `dnsbl.log`, counters and the reply database with its own or a spoofed address, and uses the box as a UDP responder.
- See also: sibling-parity C9 part (b), listed under A4.
- Sources: A:security:C1 (supported/hostile; likely)
- Cleanup: no

## A4. The module decides before Unbound's local zones, local data and cache
- Where: `P/pfb_dns_proxy.py:353-359`; `MOD:7513-7670` (only `.in-addr.arpa` skipped at `MOD:7532`)
- What: inside Unbound, local-zone and local-data answers (host overrides, DHCP-registered names, the LAN domain) and cache hits are served before the python module runs. In the proxy the module decides first for every query and only deferred queries reach Unbound.
- Scenario: a host override or local-data name that also matches a DNSBL feed, a user regex, IDN mode, noAAAA, SafeSearch, or whose TLD is not in the TLD-Allow list (`lan`, `home.arpa`, `ip6.arpa` PTR names).
- Consequence: the name is sinkholed, NXDOMAIN or NODATA although the Resolver holds a local answer that used to win. With TLD-Allow on, every local-domain host can stop resolving once the proxy is enabled. `T/test_integration_unbound.py:291` pins REFUSED only for a name the module allows.
- Sources: A:internal-interactions:C1 (supported; likely), A:sibling-parity:C9 (default; likely)
- Cleanup: no

## A5. One source can fill all 512 UDP in-flight slots; each unanswered query holds a slot for 5 s
- Where: `P/pfb_dns_proxy.py:89`, `:565-573`, `:613-629`
- What: the UDP cap is global, checked before the module decides, with no per-client share. A slot is held until Unbound answers or `--timeout` (5 s) passes, 10 s with a CNAME chase. `udp_inflight` is decremented only after `resolve` returns.
- Scenario: about 103 queries per second that Unbound does not answer within 5 s (one LAN host, spoofed sources, names under a dead zone, a denied source, unanswered non-QUERY opcodes, or every host during a WAN outage).
- Consequence: every other UDP query is silently dropped, including ones the module would answer itself and ones Unbound would answer at once from cache. Unbound alone evicts slow queries for new ones (jostle); the proxy has no such policy.
- Sources: A:resources:2 (hostile, supported; likely), A:security:C2 (hostile; likely)
- Cleanup: no

## A6. One source can hold all 128 TCP/DoT slots
- Where: `P/pfb_dns_proxy.py:85`, `:90-91`, `:523-554`
- What: the cap is global, shared by plain TCP and DoT on every address, with no per-client share and no connection lifetime limit. A slot is held 30 s idle (40 s for DoT: 10 s handshake plus 30 s), or forever with 2 bytes or one query every under 30 s.
- Scenario: one host opens 128 connections and keeps them alive or reopens them (about 4 connections per second), or 128 TCP connects to a DoT port that never handshake.
- Consequence: every further TCP and DoT client is closed at accept. DoT-only clients lose DNS; UDP clients lose TCP fallback. Unbound shortens idle timeouts as slots fill; the proxy does not.
- Sources: A:concurrency:C7 (hostile; sure), A:resources:4 (hostile; likely), A:security:C3 (hostile; sure)
- Cleanup: no

## A7. Per-query log lines have no bound, and `dns_proxy.log` is not rotated
- Where: `P/pfb_dns_proxy.py:350`, `:362`, `:378`, `:468`; `P/unbound_shim.py:78-80`, `:355`, `:367`; `INC:4061`, `INC:3566`, `INC:5259-5331`
- What: overload and malformed-report messages are limited to one per burst, but `no reply from Unbound for NAME TYPE` (one per unanswered query), a full traceback per module exception, `query task failed` and `inplace callback ... failed` are unthrottled. `daemon -o` appends them to `/var/log/pfblockerng/dns_proxy.log`, which appears in no trim or rotation code. The comment at `pfb_dns_proxy.py:621` says "the caller says so once".
- Scenario: Unbound down, restarting or slow (every DNSBL apply restarts it), or a client asking names that take over 5 s: 512 slots / 5 s is about 100 lines per second, each up to about 1 KiB of escaped name.
- Consequence: up to megabytes per minute into `/var/log`, often a small RAM disk on pfSense, until it is full and other logging breaks; a LAN client can drive the rate. `T/test_no_module.py:93` and `T/test_hostile.py:179` assert "one warning" after exactly one query, so they pin no bound.
- Sources: A:failure-paths:C2 (default; likely), A:resources:1 (hostile, supported; likely), A:security:C5 (hostile; likely), A:sibling-parity:C11 (supported; sure)
- Cleanup: no

## A8. The shim's `qname_str` does not sanitise as Unbound's does
- Where: `P/dnswire.py:131-144` (`_label_text`); `P/unbound_shim.py:168-176`; `MOD:2662-2673`, `:3248-3256`, `:3354-3372`, `:3647-3650`, `:6286-6293`, `:7399`
- What: real pythonmod `qname_str` is `dname_str()`, which prints `?` for every byte outside `[A-Za-z0-9-_*]`. The shim passes every byte 0x21-0x7E literally (only `.` and `\` escaped as `\.` and `\\`) and writes the rest as `\DDD`. The module was written against the sanitised form: it splits and compares names on `.` and puts the name unescaped into CSV log lines and text RRs; `_log_text` escapes backslashes again.
- Scenario: a LAN client queries a name whose labels hold `,` `"` `<` `>` `'` `|` `;` `/`, a space, a control byte, or a literal dot inside one label (wire labels `[a.b][example][com]`, shim text `a\.b.example.com.`), under a blocked zone.
- Consequence: attacker-chosen punctuation reaches `dnsbl.log`, `dns_reply.log`, `unified.log` and their readers (PHP reports, widgets, sqlite counters): shifted or forged fields, stored markup if a viewer does not escape, `\092032`-style double escapes. The module walks suffixes of a name that is not under them, so block and allow verdicts, regex rules, whitelist entries and the decision memo differ between proxy mode and Unbound-hosted mode.
- Sources: A:external-contracts:1 (hostile; likely), A:internal-interactions:C4 (hostile; likely), A:internal-interactions:C5 (hostile; likely), A:local-logic:11 (hostile; suspicion)
- Cleanup: no

## A9. Unbound's deliberate silence becomes a SERVFAIL from the proxy
- Where: `P/pfb_dns_proxy.py:347-352`, `:360-363`, `:380-382`, `:567-573`
- What: silence from Unbound is turned into a SERVFAIL reply and a warning line after `--timeout`. Unbound stays silent on purpose for `access-control: ... deny` and when `ip-ratelimit` drops a query. Nothing in the proxy tells "denied" from "down".
- Scenario: packets from (or spoofed as) a source in a denied network, or a rate-limited client, at about 100 queries per second.
- Consequence: the box answers sources the admin told it never to answer (reflection toward spoofed victims, confirmation a resolver is there); each packet holds a UDP slot for 5 s and writes a log line, so all UDP service can be dropped for every client.
- See also: external-contracts 3 part (b), listed under A12.
- Sources: A:security:C4 (supported/hostile; likely), A:sibling-parity:C10 (hostile; likely)
- Cleanup: no

## A10. An address that cannot be bound at start is skipped for the life of the process
- Where: `P/pfb_dns_proxy.py:230-239`, `:729-733`; `INC:3977-3980`, `INC:4131-4144`
- What: `bind_all` skips a failing address with one warning and nothing retries. Loopback always binds, so the process stays up, the supervisor does not relaunch it and `pfb_dns_proxy_running()` reports healthy. The PHP side restarts the proxy only when the rc script text changes, and the address list is unchanged.
- Scenario: the proxy starts before an address is usable (DHCP, PPPoE, VPN, late VLAN, CARP VIP not yet configured, tentative IPv6 address, interface flap, port 53 still held by the Unbound being moved). The address appears later.
- Consequence: clients using that address get no DNS (UDP, TCP, DoT) until someone restarts the service. The only trace is one line in `dns_proxy.log`.
- Sources: A:concurrency:C2 (supported; likely), A:failure-paths:C4 (supported; likely), A:state-consistency:C1 (supported; likely)
- Cleanup: no

## A11. While Unbound restarts, every forwarded query is answered SERVFAIL at once
- Where: `P/pfb_dns_proxy.py:604-629`, `:642-659`, `:349-351`, `:361-363`
- What: one UDP datagram is sent to Unbound and never resent. A closed port returns ICMP port-unreachable through `error_received`, TCP gets ECONNREFUSED; the proxy answers SERVFAIL immediately, with no retry and no wait up to `--timeout`.
- Scenario: any Unbound restart or reload while the proxy keeps running (pfSense restarts Unbound on many events; a DNSBL reload restarts Unbound and then the proxy, `INC:13538-13541`).
- Consequence: a short restart that clients used to ride out by retransmitting into silence becomes an immediate SERVFAIL, which stub resolvers treat as final; one log line per query as well.
- Sources: A:concurrency:C3 (default; likely), A:failure-paths:C13 (default; likely)
- Cleanup: no

## A12. The proxy gives up after 5 s and answers SERVFAIL while Unbound is still resolving
- Where: `P/pfb_dns_proxy.py:349-351`, `:361-363`, `:613-629`, `:678`
- What: `--timeout` defaults to 5 s, also the common stub timeout. Unbound's own retry budget is far longer and it answers slow resolutions late.
- Scenario: a cold-cache or slow-authoritative lookup that Unbound finishes after 6-10 s.
- Consequence: the client gets SERVFAIL at 5 s (and the module logs a servfail reply) where Unbound alone would have answered late or let the client retry into the finished answer.
- See also: external-contracts 3 part (b) (clients Unbound deliberately drops now get a SERVFAIL), which is entry A9.
- Sources: A:concurrency:C4 (default; likely), A:external-contracts:3 (supported; likely)
- Cleanup: no

## A13. Queries are lost while the module boots; the docstring says none is
- Where: `P/pfb_dns_proxy.py:207-208`, `:213`, `:729-744`
- What: listeners are bound before `boot()` and served only after it. Datagrams wait only up to the socket receive buffer (FreeBSD default about 42 KiB, from memory) and TCP has `backlog=100`; boot loads every DNSBL list. The docstring claims "none is lost while the module boots".
- Scenario: any start or restart with large lists on a busy LAN.
- Consequence: port 53 is open but silent for the whole boot; queries beyond the buffers are dropped; those that fit are answered seconds late in one burst (up to 512 forwarded at once) after clients gave up. Clients see timeouts, not refusals, so they do not fail over quickly.
- Sources: A:claims-vs-code:C14 (default; suspicion), A:concurrency:C8 (default; likely), A:resources:7 (default; likely)
- Cleanup: no

## A14. Every proxy restart discards in-flight work and leaves the port unheld between stop and bind
- Where: `P/pfb_dns_proxy.py:487-503`, `:575-588`; `INC:13538-13542`
- What: on stop, UDP tasks are cancelled without an answer and TCP/DoT connections are closed. Between the old process's exit and the new bind nothing holds the port.
- Scenario: any DNSBL reload that is not a zero-downtime swap restarts the proxy (`INC:13540`); rc stop polls once per second, then Python start, then module boot.
- Consequence: each reload drops in-flight queries and refuses or loses new ones for the stop plus start interval; both Unbound and the proxy now restart in sequence.
- Sources: A:state-consistency:C10 (default with proxy on; likely)
- Cleanup: no

## A15. The proxy admits 128 TCP/DoT clients, each with its own Unbound connection; Unbound serves far fewer
- Where: `P/pfb_dns_proxy.py:90`, `:531`, `:632-659`; `INC:12488-12494`
- What: each client connection keeps its own Unbound TCP connection for its whole life. Unbound's limit is `incoming-num-tcp` (10 by default, also pfSense's, from memory); the clause the PR writes does not raise it.
- Scenario: more TCP/DoT clients with a connection open than Unbound has TCP slots (for example 30 phones using DoT).
- Consequence: the kernel completes the connect, Unbound never reads, the proxy waits 5 s and answers SERVFAIL with a log line; reused upstream connections are closed under clients. The real cap is Unbound's and the failure is a timeout, not a refusal.
- Sources: A:external-contracts:10 (supported; suspicion), A:resources:3 (supported; suspicion)
- Cleanup: no

## A16. The DoT certificate and TLS port are read once at start; a change never restarts the proxy
- Where: `P/pfb_dns_proxy.py:696-704`, `:724`; `P/pfsense_dot.py:61-87`, `:97-114`; `INC:4040`, `INC:4131-4144`
- What: the TLS context and DoT port come from `config.xml` once. The rc script holds only `--dot --pfsense-config ...`, so a certificate or `tlsport` change does not change its text, and `pfb_dns_proxy_ensure_running()` restarts only on a text change.
- Scenario: the Resolver's certificate is renewed (ACME) or replaced, or the admin changes the TLS port.
- Consequence: DoT keeps serving the old certificate until an unrelated restart; once it expires strict DoT clients (Android Private DNS) lose DNS. A changed port: the proxy serves the old port and nothing listens on the new one.
- Sources: A:resources:10 (supported; likely), A:state-consistency:C2 (supported; likely), A:ui-behaviour:C14 (supported; likely)
- Cleanup: no

## A17. A DoT set-up failure at start is held for the life of the process
- Where: `P/pfb_dns_proxy.py:696-704`, `:732-733`
- What: `(None, None)` is "DoT off" forever, with one error line; a DoT port busy at start is skipped the same way. The cause can go away and the proxy never learns.
- Scenario: the proxy boots while the referenced certificate is missing or its key unusable, then the admin fixes it; or the DoT port is still held by the Unbound being moved off it.
- Consequence: DoT stays off although the configuration says on; fixed only by a restart nothing triggers.
- Sources: A:state-consistency:C3 (supported; likely)
- Cleanup: no

## A18. "DoT off" has no operator-visible form; the service shows as running
- Where: `P/pfb_dns_proxy.py:696-704`, `:732-733`, `:750-751`; UI promise at `UI:2883`; status at `pfblockerng.xml:52`; `INC:12483`
- What: with `--dot` and a certificate that is missing, unusable or passphrase-protected, or a DoT port that binds nowhere, the proxy logs one line and serves plain DNS only. The move deletes `unbound/enablessl`. Nothing else reports the condition.
- Scenario: Resolver has SSL/TLS Service on, operator ticks DNS Proxy, certificate cannot be loaded or port 853 is taken. Ran `--dot --pfsense-config /nonexistent`: exit 0, one `error:` line, plain listener up.
- Consequence: DoT clients lose service; the Services page shows running, the DNSBL page shows the option on, no notice is filed.
- Sources: A:ui-behaviour:C1 (supported; likely)
- Cleanup: no

## A19. EDNS(0) padding is lost for DoT clients
- Where: `P/pfb_dns_proxy.py:515-555`, `:632-664`
- What: Unbound pads only when the query arrived on a TLS comm point (`msgparse.c:1029-1038`, `msgencode.c:960`). The proxy terminates TLS and forwards plain TCP plus PROXYv2, so Unbound never pads; the proxy's own answers never pad either. RFC 7830 section 4: a responder MUST pad when the query carried the Padding option.
- Scenario: a DoT client (Android Private DNS, stubby, systemd-resolved) sends queries with the Padding option.
- Consequence: response sizes on the encrypted channel are no longer padded to 468-byte blocks; the traffic-analysis protection clients had with the Resolver's own DoT goes away silently.
- Sources: A:external-contracts:2 (supported; likely)
- Cleanup: no

## A20. DoT ignores the TLS settings the Resolver honoured from Custom Options
- Where: `P/pfsense_dot.py` (whole); `P/pfb_dns_proxy.py:696-704`
- What: only `sslcertref` and `tlsport` are read; `tls-ciphers`, `tls-ciphersuites`, `tls-min-version` are ignored and Python `ssl` defaults apply.
- Scenario: an operator who restricted ciphers or protocol versions for compliance.
- Consequence: the restriction silently stops applying to DoT once the proxy is on.
- Sources: A:external-contracts:16 (supported; suspicion)
- Cleanup: no

## A21. Unbound's loopback ports trust every local process
- Where: `INC:12488-12490`, `INC:3548-3551`; `P/pfb_dns_proxy.py:613-629`, `:642-654`
- What: Unbound accepts a PROXYv2 header from anyone who can reach `127.0.0.1:5353` and serves plain DNS on `127.0.0.1:5354` with no module. No secret or peer check exists between proxy and Unbound.
- Scenario: any local unprivileged process queries port 5354, or sends its own PROXYv2 header to 5353 naming any client address.
- Consequence: DNSBL, SafeSearch and group policy are bypassed for that process; its queries appear under an address of its choosing and pass Unbound's ACL as that address.
- Sources: A:security:C6 (hostile; likely)
- Cleanup: no

## A22. The issue's mode "pfB-DNS on, DNSBL off" is not delivered; the launcher never passes `--no-module`
- Where: `P/pfb_dns_proxy.py:18`, `:25-28`, `:687`, `:736`; `INC:4037-4061`, `INC:4049-4051`; spec `pfb-issues.md:16-27`, `:87`
- What: issue #3515 (Modes table, Verification, amended owner decision of 2026-10-18: own "pfB-DNS" tab, toggle independent of DNSBL) asks for a mode where the proxy runs with no module and no DNSBL decision. The Python side implements `--no-module` with tests, but the rc command line always passes `--module-dir /var/unbound` and never `--no-module`. The PR body describes a checkbox on the DNSBL page and does not mention the flag.
- Scenario: proxy running while DNSBL is off (the rc comment says this state is kept after an abandoned restore: snapshot set, DNSBL disabled).
- Consequence: the spec'd mode is absent. In that state the proxy boots `pfb_unbound.py` from whatever is left in `/var/unbound`: stale lists keep blocking with DNSBL "off", or, if the file is gone, the process exits and relaunches every 5 s with DNS down. About 320 test lines and a documented flag describe a mode that is not live.
- Sources: A:claims-vs-code:C1 (supported; sure/likely), A:cleanup:C17 (supported; likely), A:internal-interactions:C8 (supported; suspicion)
- Cleanup: no

## A23. A permanent start failure repeats every 5 s forever, reloading the lists each time
- Where: `INC:4061`; `P/pfb_dns_proxy.py:765-771`, `:120-126`
- What: `daemon -r -R 5` relaunches without limit or backoff. A permanent failure (no address binds, unknown user, `init_standard()` false, import error) repeats, each time binding, loading the lists and writing its error or traceback.
- Scenario: module dir broken after an update; port 53 held by another process.
- Consequence: continuous CPU and memory churn plus endless log growth with LAN DNS down. The docstring names this cost for DoT only.
- Sources: A:resources:23 (supported; likely)
- Cleanup: no

## A24. "The proxy exits only when no plain address binds" is not true
- Where: PR body "Shipped proxy"; `P/pfb_dns_proxy.py:38-39`, `:723`, `:735-736`, `:765-771`
- What: the proxy also exits on an unknown user or refused drop, on any module boot failure (uncaught), on a DoT temp-file `OSError`, and on a non-`OSError` from `bind()` (`--port 70000` gives `OverflowError`).
- Scenario: `/var/unbound/pfb_unbound.py` missing or failing to import at start.
- Consequence: relaunch loop every 5 s with every client-facing address down, while the text promises exit only for the no-address case.
- Sources: A:claims-vs-code:C6 (supported; sure)
- Cleanup: no

## A25. The module runs synchronously on the only thread; a blocking call stalls every client
- Where: `P/pfb_dns_proxy.py:321-325`; `MOD:2994`, `MOD:3406`
- What: `module.operate()` and the callbacks run on the single event-loop thread. Inside Unbound a blocking call stalled one of N worker threads. The module has blocking paths (`time.sleep(0.25)` retry loops in the direct-log and DB paths).
- Scenario: log file or DB briefly locked.
- Consequence: all DNS for the LAN pauses for the length of the block; UDP slots fill meanwhile.
- Sources: A:resources:24 (supported; suspicion)
- Cleanup: no

## A26. Every log line is a synchronous flushed write to the stderr pipe on the event-loop thread
- Where: `P/unbound_shim.py:78-80`; `P/pfb_dns_proxy.py:350`, `:362`, `:570`
- What: `shim._log` writes and flushes on the loop thread; "no reply from Unbound" is one line per failed query.
- Scenario: Unbound down under load, or the `daemon` supervisor slow, stopped or dead.
- Consequence: a full pipe blocks the whole event loop, so all DNS stalls; a dead reader raises `BrokenPipeError` out of the handlers.
- See also: the log-growth part is entry A7.
- Sources: A:concurrency:C14 (supported; suspicion)
- Cleanup: no

## A27. Each forwarded reply (up to 64 KiB) is parsed and regrouped synchronously on the one loop
- Where: `P/pfb_dns_proxy.py:365`, `:369`, `:401`; `P/dnswire.py:264-293`; `P/unbound_shim.py:196-227`
- What: client queries are capped at 8 records so "a hostile packet costs a constant", but the reply to a forwarded query (up to about 5,900 records by the `*11` check) is parsed, grouped into rrsets and handed to the module on the event loop. The caps count queries and connections, not cost.
- Scenario: a client repeatedly queries, over TCP, a name it controls whose answer is a 64 KiB rrset that Unbound serves from cache.
- Consequence: the single thread is saturated by parsing; every client's latency rises, then the UDP cap fills. `--no-module` is not affected.
- Sources: A:resources:6 (hostile; suspicion)
- Cleanup: no

## A28. The write to Unbound over TCP (`drain()`) has no timeout
- Where: `P/pfb_dns_proxy.py:647-652`
- What: connect and reads are under `wait_for`; `await self._writer.drain()` is not, and `resolve()` has no overall deadline. The client's idle timeout does not run while `resolve()` is awaited.
- Scenario: Unbound stops reading (stopped, hung, full buffers) while a client sends queries near 64 KiB over TCP.
- Consequence: the client handler waits without limit and holds one of 128 slots; enough of them and new TCP/DoT clients are turned away.
- Sources: A:concurrency:C6 (latent; suspicion), A:failure-paths:C12 (latent; suspicion), A:local-logic:14 (hostile; suspicion), A:project-rules:C17 (hostile; suspicion)
- Cleanup: no

## A29. A timeout on a reused upstream TCP connection is retried, not only an idle close
- Where: `P/pfb_dns_proxy.py:642-659` (comment at `:657`), docstring `:15`
- What: `reused` is true for any existing writer and the `except (OSError, IncompleteReadError, TimeoutError)` retries on a fresh connection for every failure. The comment says "a connection Unbound closed while idle gets one fresh try, nothing else does". `_forward_udp` never retries.
- Scenario: second or later query on one client TCP/DoT connection; Unbound takes longer than `--timeout`.
- Consequence: the query is sent to Unbound twice; the client waits 10 s or more instead of 5 s for its SERVFAIL; the connection's other queries wait behind it; every persistent TCP client doubles upstream load during a stall. `T/test_hostile.py:279` pins only the closed-while-idle case.
- See also: claims-vs-code C2 also states the per-stage timeout of entry A30.
- Sources: A:claims-vs-code:C2 (default; sure), A:concurrency:C5 (supported; sure), A:failure-paths:C11 (default; sure), A:local-logic:1 (default; sure), A:sibling-parity:C5 (supported; sure)
- Cleanup: no

## A30. `--timeout` bounds each await on the TCP hop, not the query; TCP replies are not matched to the query id
- Where: `P/pfb_dns_proxy.py:647-654` vs `:625`, `:605`, `:15`, `:384-404`
- What: UDP uses one `wait_for` for the whole exchange. TCP applies `timeout` to connect, to the 2-byte length and to the body separately. TCP replies are not matched to the query id; UDP replies are.
- Scenario: Unbound accepts and trickles; a slow resolution on a persistent TCP/DoT connection (first attempt 5+5, retry 5+5+5); a SafeSearch chase doubles it.
- Consequence: a TCP/DoT query can take up to 3x `--timeout` per attempt, 25 s with the retry and 50 s with a chase, holding the client slot; the documented "wait for Unbound before answering SERVFAIL (default 5)" holds only for UDP.
- See also: resources 5 also states the retry of A29 and the unbounded `drain()` of A28.
- Sources: A:resources:5 (supported; sure by reading), A:sibling-parity:C6 (supported; likely)
- Cleanup: no

## A31. Non-QUERY opcodes: silence from Unbound is a silent drop, not a logged SERVFAIL
- Where: `P/pfb_dns_proxy.py:337-338`; docstring `:15`, `:26-27`
- What: for opcode != 0 the proxy returns `await forward(wire)` directly. `None` (timeout, no descriptor) means no reply and no log line, in both modes. Every other forwarding path turns `None` into a logged SERVFAIL; the docstring says "silence is a SERVFAIL".
- Scenario: a NOTIFY, UPDATE or STATUS packet while Unbound is down, slow, restarting or out of descriptors.
- Consequence: UDP client gets nothing; TCP/DoT client gets no frame and waits; nothing is logged. `T/test_frontend_e2e.py:192` covers the answering case only.
- Sources: A:claims-vs-code:C3 (supported; sure), A:failure-paths:C9 (default; sure), A:sibling-parity:C1 (supported; sure)
- Cleanup: no

## A32. Shutdown runs the module's `deinit` with no time budget; the rc script sends KILL 5 s after TERM
- Where: `P/pfb_dns_proxy.py:130-135`, `:487-503`, `:759-762`; `MOD:3948-4031`, `:968-972`, `:1018-1024`; `INC:4064-4099`
- What: `deinit` runs synchronously on the loop thread after `frontend.stop()`: up to five thread joins of 5 s each (worst case 25 s); on FreeBSD each watcher sits in `kqueue.control(None, 1, 2.0)` which the stop Event does not wake. The DB worker and log listener drain only after the watcher joins. While `deinit` blocks the loop runs no signal handler. The rc stop sends KILL 5 s after TERM.
- Scenario: stop or restart (every DNSBL reload restarts the proxy) while a module thread is busy or slow to wake.
- Consequence: KILL lands mid-`deinit`: queued counters and log lines are lost, sqlite files closed uncleanly, stale observer socket and pidfiles left, "ignored TERM for 5 s" logged. Inside Unbound the same `deinit` had no such deadline.
- Sources: A:concurrency:C9 (default; suspicion), A:failure-paths:C20 (supported; suspicion), A:internal-interactions:C6 (supported; suspicion), A:resources:8 (supported; suspicion), A:state-consistency:C9 (supported; suspicion)
- Cleanup: no

## A33. SIGTERM/SIGINT handlers are installed only after bind, drop, boot and listeners
- Where: `P/pfb_dns_proxy.py:736`, `:754-757`
- What: the handlers are added after `boot()`, `serve_listeners` and `serve_observer`.
- Scenario: TERM during boot (a restart requested right after a start; boot is the long step).
- Consequence: default action: the process dies with no `shutdown(module)`, although `init_standard` may already have started threads and opened sqlite. A SIGINT in that window is a traceback.
- Sources: A:concurrency:C10 (default; sure)
- Cleanup: no

## A34. An upstream SERVFAIL is logged and counted twice
- Where: `P/pfb_dns_proxy.py:368-372`, `:406-413`; `MOD:3480-3525`, `:3877-3888`, `:7691-7695`
- What: for a SERVFAIL (or REFUSED) from Unbound the proxy gives MODDONE a non-None `return_msg` built from the error reply with `return_rcode = 2`. The module logs a `reply` row with the client address and enqueues `("resolver",)`; `_send` then fires `reply_servfail`, which logs a `servfail` row and counts again. Inside Unbound `return_msg` is NULL there, the MODDONE line is attributed to the resolver (127.0.0.1, not counted), so the count is 1.
- Scenario: any client query Unbound answers SERVFAIL (validation failure, unreachable upstream).
- Consequence: `totalqueries` in `pfb_py_resolver.sqlite` rises by 2 per SERVFAIL; `dns_reply.log` gets two client-attributed rows.
- Sources: A:internal-interactions:C2 (default; likely), A:local-logic:2 (default; likely), A:sibling-parity:C8 (default; likely)
- Cleanup: no

## A35. The reply log loses the `cache` and `local` kinds; every relayed answer is `reply`
- Where: `P/unbound_shim.py:7-10`, `:103-107`; `P/pfb_dns_proxy.py:358-374`, `:406-413`; `MOD:3501-3503`, `:3639-3645`, `:3835-3875`
- What: `reply_cache` and `reply_local` are registered but never fired. Every forwarded query is shown to the module as a fresh resolution (NEW then MODDONE) and logged as `reply`, including answers Unbound served from cache or local data. The PR body's "Known limits" says nothing about reply logging.
- Scenario: DNS Reply logging on; a client asks `example.com` twice, or a host override.
- Consequence: `dns_reply.log` never shows `cache` or `local`; the type column and TTL handling for cache hits change (remaining TTL, first answer rrset's type); reports and statistics that split by kind change meaning when the toggle is flipped.
- Sources: A:claims-vs-code:C15 (default; suspicion), A:internal-interactions:C3 (default; sure), A:sibling-parity:C7 (default; likely), A:state-consistency:C4 (default with proxy on; sure)
- Cleanup: no

## A36. Type names outside a 21-entry table read `TYPE<n>` where Unbound prints the mnemonic
- Where: `P/dnswire.py:35-57`, `:85-86`; `P/unbound_shim.py:183-185`, `:219`
- What: `_TYPE_NAMES` has 21 entries; Unbound's sldns table names all assigned types (CAA, NAPTR, TLSA, SSHFP, HINFO, SPF, LOC, URI, AXFR/IXFR). `qclass_str` also gives `CLASS3` for CH where Unbound gives `CH` (not read by the module today).
- Scenario: a client queries CAA or any type not in the table.
- Consequence: the module's reply and block logs show `TYPE257` where the same install showed `CAA`; anything keyed on the type text sees a different value in proxy mode. `T/test_unbound_shim.py:200` asserts `TYPE65280` only, so the gap is untested.
- Sources: A:local-logic:10 (default; likely), A:sibling-parity:C17 (supported; sure)
- Cleanup: no

## A37. Supplementary groups are cleared (`setgroups([])`), not "set to NAME's"
- Where: `P/pfb_dns_proxy.py:149-157`; docstring `:21-22`, `:150-151`; `T/test_privilege_drop.py:249`
- What: the docstring says "supplementary groups, group and user are set to NAME's" and that root-to-root "changes nothing". The code calls `os.setgroups([])` and never `os.initgroups`. Unbound does `initgroups()` for its `username`. The test asserts `"Groups": []`, pinning the code, not the claim.
- Scenario: the `unbound` account has a supplementary group that grants access to a log, list, GeoIP database, feed file or socket.
- Consequence: Unbound hosting the module has that access; the proxy hosting the same module does not, and the file access (or the boot) fails only in proxy mode.
- Sources: A:claims-vs-code:C7 (supported; sure), A:external-contracts:9 (supported; suspicion), A:failure-paths:C26 (supported; suspicion), A:local-logic:9 (default; sure mechanism, suspicion consequence)
- Cleanup: no

## A38. The SafeSearch chase ignores the reply's TC bit and rcode; a failed chase yields the baked address
- Where: `P/pfb_dns_proxy.py:384-404`; `MOD:7340-7363`
- What: `_chase_cname` reads only `.answers` of Unbound's reply. A silent Unbound, a SERVFAIL/REFUSED reply and a truncated reply are all "the target has no records"; the reply's id, rcode, TC bit and question are never looked at. The final answer takes flags from the planted message. A reply that fails to parse is a SERVFAIL while silence is the baked address.
- Scenario: SafeSearch CNAME redirect over UDP; Unbound answers the chase with TC set (large or signed answer; without client EDNS the limit is 512), or with SERVFAIL, or not at all.
- Consequence: the client gets the baked, possibly stale address (after the full timeout when silent), or a partial answer with TC clear so it never retries over TCP, presented as a normal answer; "resolved to nothing" and "could not ask" are indistinguishable. No test drives the chase with a silent or failing upstream.
- See also: failure-paths C10 and local-logic 3 also touch A39 (no log line) and A41 (chase size).
- Sources: A:failure-paths:C10 (supported; sure mechanism), A:local-logic:3 (supported; suspicion), A:sibling-parity:C3 (supported; likely), A:state-consistency:C17 (supported; suspicion)
- Cleanup: no

## A39. A chase that gets no reply from Unbound logs nothing
- Where: `P/pfb_dns_proxy.py:400-401`
- What: `_chase_cname` treats `forward` returning `None` as "no answers" silently; the two sibling call sites log `no reply from Unbound for ...`.
- Scenario: SafeSearch CNAME entry (duckduckgo, pixabay); Unbound does not answer the chase query.
- Consequence: the client silently gets the baked address or a lone CNAME; the operator has no trace that Unbound was unreachable for the target.
- Sources: A:sibling-parity:C2 (supported; sure)
- Cleanup: no

## A40. The chase query carries RD only; the client's CD bit is not copied
- Where: `P/pfb_dns_proxy.py:399`; `T/test_safesearch.py:144-153`
- What: the chase differs from the first forward, which is the client's own bytes; the chase reply's rcode is discarded.
- Scenario: client sends CD=1 for a SafeSearch CNAME name whose target fails validation.
- Consequence: the client that asked for checking disabled gets the baked address instead of the unvalidated answer. The test pins RD-only, so this may be intended.
- Sources: A:local-logic:4 (supported; suspicion)
- Cleanup: no

## A41. Replies the proxy builds itself are not fitted to the client's UDP size and never set TC
- Where: `P/pfb_dns_proxy.py:245-260`, `:384-404`, `:545`, `:575-584`; `P/dnswire.py:123`
- What: `_answer` and `_error` never truncate or set TC. `_edns_for` always advertises 1232 and the chase query advertises 1232 whatever the client advertised; the result is re-encoded with rdata names expanded and one CNAME prepended. Over TCP a reply above 65,535 bytes makes `struct.pack("!H", ...)` raise.
- Scenario: SafeSearch CNAME redirect over UDP when the target's answer is large (many A/AAAA, RRSIGs with DO), or the client sent no OPT or a small payload size; source address may be spoofed.
- Consequence: a UDP reply larger than the client accepts (dropped, rejected or fragmented), where Unbound truncates and sets TC; about 1.2 KiB for a 30-byte query toward a spoofed address; over TCP the handler dies and the connection closes without an answer.
- Sources: A:external-contracts:4 (supported; suspicion), A:resources:20 (supported; suspicion), A:security:C12 (supported; suspicion), A:sibling-parity:C4 (supported; likely), A:state-consistency:C18 (default with proxy on; suspicion)
- Cleanup: no

## A42. Self-built replies never check the query's EDNS version and drop all options
- Where: `P/pfb_dns_proxy.py:245-253`
- What: the reply OPT is always version 0, size 1232. RFC 6891 section 6.1.3 requires BADVERS for version > 0; Unbound sends it.
- Scenario: a query with EDNS version 1 for a blocked name; a client sending a COOKIE option.
- Consequence: the proxy answers NOERROR with the block address and an OPT claiming version 0, while the same query for an unblocked name gets BADVERS from Unbound.
- Sources: A:external-contracts:5 (latent; suspicion), A:local-logic:20 (hostile; sure)
- Cleanup: no

## A43. The "one log line per burst" flags re-arm only when the count reaches zero
- Where: `P/pfb_dns_proxy.py:48-49`, `:505-513`, `:552-554`, `:567-571`, `:586-588`
- What: `tcp_overloaded` clears only when `_clients` is empty; `udp_overloaded` only when `udp_inflight == 0`.
- Scenario: a busy resolver that always has at least one TCP/DoT client connected (persistent DoT clients) or one UDP query in flight; overload happens, ends, and happens again later.
- Consequence: only the first overload is ever logged, possibly for the life of the process; later drops and refused connections are silent and no count exists. Conversely a client cycling 129 connections then closing all gets one line per cycle. `T/test_connection_limits.py:221` tests the re-log only after a full drain.
- Sources: A:claims-vs-code:C13 (default; sure), A:concurrency:C13 (default; sure), A:failure-paths:C17 (hostile; likely), A:local-logic:13 (supported; sure), A:resources:9 (supported; likely), A:sibling-parity:C20 (supported; likely), A:state-consistency:C11 (supported; sure), A:ui-behaviour:C4 (default; likely)
- Cleanup: no

## A44. Only the first malformed observer report in the life of the process is logged
- Where: `P/pfb_dns_proxy.py:319`, `:424-431`; `P/unbound_shim.py:364-367`
- What: `_malformed_reported` is set once and never cleared. In the other direction, a module callback that raises on reports is logged once per report with no limit.
- Scenario: one malformed datagram early; weeks later the observer and proxy disagree on the report format (package upgraded, one side not restarted).
- Consequence: total loss of upstream-block logging and the Upstream counter produces no log line; "all reports rejected" looks like "no upstream blocks".
- Sources: A:failure-paths:C18 (latent; likely), A:state-consistency:C12 (supported; sure), A:ui-behaviour:C5 (default; sure)
- Cleanup: no

## A45. Every upstream failure is flattened to "no reply from Unbound"
- Where: `P/pfb_dns_proxy.py:613-627`, `:642-659`, `:350`, `:362`
- What: descriptor exhaustion (`EMFILE` at `:621`), connection refused, a send error and a timeout all become `None`; the real `OSError` is discarded. The comment at `:621` says "the caller says so once"; the caller says it per query and never says what happened.
- Scenario: the proxy runs out of descriptors, or Unbound's port is closed.
- Consequence: the operator investigates Unbound while the cause is the proxy's own descriptor limit or a refused connection. `T/test_hostile.py:179` checks the count of warnings, not the cause.
- Sources: A:failure-paths:C3 (supported; sure)
- Cleanup: no

## A46. No total descriptor budget is stated or checked
- Where: `P/pfb_dns_proxy.py:89-90`, `:621-622`
- What: 512 upstream UDP sockets + 128 x 2 TCP + 3 per listen address + lingering TLS + module files, against whatever limit `daemon` inherits.
- Scenario: a limit of 1,024 (Linux default, tests) or a lowered limit, under load at both caps.
- Consequence: forwards fail as SERVFAIL with a log line each, and accepts fail, before either cap is reached.
- Sources: A:resources:27 (supported; suspicion)
- Cleanup: no

## A47. The observer drops every `OSError` from `sendto` silently, for ever
- Where: `P/pfb_upstream_observer.py:60-63`, `:91-94`
- What: the swallow covers the transient cases the comment names and permanent ones: `EACCES`, `ENOENT`, `ECONNREFUSED`, `EBADF` after `deinit()`. It never warns once, unlike the `except Exception` branch.
- Scenario: the proxy runs as a user other than Unbound's, could not create its socket, or the two working directories differ.
- Consequence: upstream-block detection is silently dead; no log on either side says so.
- Sources: A:failure-paths:C16 (supported; sure mechanism)
- Cleanup: no

## A48. "Only its owner (the user Unbound runs as) can report" holds only when `--user` matches Unbound's user
- Where: `P/pfb_dns_proxy.py:19`, `:434-435`, `:447-448`; `P/pfb_upstream_observer.py:93-94`
- What: the socket's owner is whoever the proxy runs as. Without `--user` (the default: keep) that is root, mode 0600, and Unbound (`unbound`) gets `EACCES` on every `sendto`, swallowed silently.
- Scenario: proxy started without `--user`, or with a different user than Unbound's (the rc script passes `--user unbound`).
- Consequence: upstream-block logging is off with no log line on either side.
- See also: the bind-then-chmod window this candidate mentions is entry A54.
- Sources: A:claims-vs-code:C8 (latent; likely)
- Cleanup: no

## A49. A report larger than the platform's Unix datagram limit is dropped silently
- Where: `P/pfb_upstream_observer.py:89-95`; `P/pfb_dns_proxy.py:95-97`
- What: the report is one Unix datagram, hex-encoded (doubling it). Its limit is `net.local.dgram.maxdgram` (2048 on older FreeBSD, 8192 on newer, from memory), not the proxy's 8 options x 8192 hex digits + 1024 name (about 66 KiB). `EMSGSIZE` is an `OSError`, swallowed by the same `except OSError: pass` that means "proxy not listening".
- Scenario: an upstream reply with a long EDE EXTRA-TEXT or other large options (padding, NSID, cookies) next to the EDE, while the Resolver forwards (for example over TLS).
- Consequence: that upstream block is never logged or counted, with no warning anywhere.
- See also: resources 18 also states the option-over-4-KiB point of A50.
- Sources: A:external-contracts:8 (supported; suspicion), A:resources:18 (supported; suspicion)
- Cleanup: no

## A50. Observer and proxy disagree on report limits; one large option makes the whole report "malformed"
- Where: `P/pfb_dns_proxy.py:95-97`, `:275-287`; `P/pfb_upstream_observer.py:84-92`
- What: the observer sends every EDNS option at any length. The proxy rejects a report with more than 8 options or an option over 8192 hex digits. The comment on `MAX_REPORT_OPTION_HEX` says 4 KiB is "more than an upstream UDP reply holds", but upstream replies also arrive over TCP and DoT, up to 64 KiB.
- Scenario: an upstream reply with more than 8 EDNS options, or one option over 4 KiB (padding, a long EDE text set).
- Consequence: that upstream block is not logged, and the first such report burns the single "malformed" warning, hiding later real corruption.
- Sources: A:claims-vs-code:C16 (latent; suspicion), A:sibling-parity:C19 (latent; likely)
- Cleanup: no

## A51. Upstream-block reports are dropped silently when the proxy's receive buffer is full or the proxy is restarting
- Where: `P/pfb_upstream_observer.py:91-94`; `P/pfb_dns_proxy.py:420-431`, `:591-596`
- What: reports queue in the Unix socket's receive buffer (a few KiB to 16 KiB on FreeBSD, from memory) while the single event loop is busy; the sender is non-blocking and drops on a full buffer, a missing socket or an oversize datagram.
- Scenario: a burst of upstream responses while the loop is in a long `operate()` or parsing, or any apply, which restarts the proxy for seconds while Unbound keeps resolving.
- Consequence: the Upstream counter and `dnsbl.log` under-count upstream blocks with no trace. In Unbound-hosted mode the callback is in-process and cannot drop; the counter is presented as equal.
- Sources: A:resources:19 (supported; suspicion), A:state-consistency:C6 (supported; likely)
- Cleanup: no

## A52. Whether the observer's `client` is the PROXYv2 client or 127.0.0.1 is not established
- Where: `P/pfb_upstream_observer.py:83-86`; `P/pfb_dns_proxy.py:288-289`; `MOD:3291-3317`, `:3903-3916`
- What: the report's `client` is `qstate.mesh_info.reply_list.query_reply.addr` inside the Unbound behind the proxy. Behind `proxy-protocol-port`, Unbound's `comm_reply` holds both the transport peer and the PROXYv2 client; which one pythonmod's `addr` exposes is not established. Only the first `reply_list` entry is reported, and a response with no waiting client reports `""`, which the module turns into `127.0.0.1`.
- Scenario: forwarding Resolver, proxy on, an upstream blocks `bad.example` for LAN client 192.168.1.50.
- Consequence: if `addr` is the transport peer, every Upstream_Block line in `dnsbl.log` names 127.0.0.1; with several clients waiting only one is named. The tests build the report by hand and cannot show it.
- Sources: A:internal-interactions:C9 (supported; suspicion), A:state-consistency:C5 (supported; suspicion)
- Cleanup: no

## A53. `stop()` unlinks the observer socket by path without checking it is its own; start replaces any socket there
- Where: `P/pfb_dns_proxy.py:437-444`, `:494-499`
- What: the socket is identified by path only. `serve_observer` unlinks whatever socket is at the path with no liveness check; `stop()` unlinks the path without checking that it is still the socket this process bound.
- Scenario: two proxies overlap on one `--module-dir` (a restart with changed addresses or port, a manual second instance, an old instance the rc stop could not kill: `INC:4094`). B replaces A's socket; A then stops and unlinks B's.
- Consequence: the survivor keeps a bound socket with no name; the observer's `sendto` gets ENOENT and swallows it; upstream-block detection is silently off until the next restart.
- Sources: A:concurrency:C1 (supported; likely), A:resources:14 (latent; likely), A:state-consistency:C7 (latent; likely)
- Cleanup: no

## A54. The observer socket is bound with the umask's mode and only then set to 0600; `lstat`/`unlink`/`bind` is not atomic
- Where: `P/pfb_dns_proxy.py:437-449`
- What: between `bind()` and `chmod()` the socket exists with the umask's mode; the stale-socket check and the unlink are separate path lookups.
- Scenario: the proxy is started with a permissive umask. A local process sends a forged report in the window, or wins the race after `unlink` and binds its own socket at the path.
- Consequence: forged upstream-block log lines and counters; or `bind` fails and detection is off; or the other process receives Unbound's reports (client and query name). Under umask 022 and with the directory writable only by `unbound` and root, the parties who can do this already own the account.
- Sources: A:concurrency:C15 (hostile; suspicion), A:security:C8 (latent; suspicion), A:state-consistency:C8 (supported; suspicion)
- Cleanup: no

## A55. Observer reports are trusted for `qname` and `client` without validation
- Where: `P/pfb_dns_proxy.py:275-280`, `:288-291`; `MOD:2695-2696`, `:3497-3498`
- What: `qname` is accepted as any string of 1 to 1024 characters (newlines, commas, control characters) and passed to `shim.query_info` unchanged; `client` may be empty, which the module logs as `127.0.0.1`.
- Scenario: anything running as `unbound` other than the observer sends `"qname": "x\n<forged log record>"` or `"client": ""`.
- Consequence: forged lines in the module's logs and reply database (which the GUI parses), and upstream-block events attributed to the firewall itself.
- Sources: A:security:C9 (latent; likely)
- Cleanup: no

## A56. The observer's `_sock` is one module global although Unbound runs `init_standard`/`deinit` per worker thread
- Where: `P/pfb_upstream_observer.py:43-63`; `MOD:737`
- What: each later thread replaces `_sock` and leaks the previous descriptor; the first thread's `deinit` closes the socket the others still send on.
- Scenario: Unbound with more than one thread.
- Consequence: `threads - 1` leaked descriptors; reports dropped (swallowed `OSError`) during shutdown.
- Sources: A:concurrency:C16 (supported; suspicion)
- Cleanup: no

## A57. The observer report carries no query class; the proxy files it under IN
- Where: `P/pfb_dns_proxy.py:288-291`; `P/pfb_upstream_observer.py:84-90`
- What: `query_info` defaults to class IN.
- Scenario: an upstream block on a CH-class query.
- Consequence: none visible today (the log line has no class column); the identity is incomplete.
- Sources: A:state-consistency:C19 (latent; sure)
- Cleanup: no

## A58. The observer does not relay the "raw upstream response"; the proxy rebuilds one with empty sections
- Where: `P/pfb_upstream_observer.py:7`, `:14-16`, `:84-90`; `P/pfb_dns_proxy.py:32`, `:291`; PR body "Upstream block detection"; `MOD:3918-3940`
- What: the report carries client, qname, qtype, header flags and EDNS options. The proxy builds `DnsMsg(qinfo, flags, [], [], [])`. The module's handler reads only those fields today.
- Scenario: a module change that inspects the answer section in `inplace_cb_query_response`.
- Consequence: "exactly as inside Unbound" holds only while the handler reads nothing else; such a change would see an empty section in proxy mode only.
- Sources: A:claims-vs-code:C17 (default; sure)
- Cleanup: no

## A59. Hostile packets are parsed, and the module run, outside Unbound's chroot
- Where: `P/pfb_dns_proxy.py:149-157`, `:734-736`; `INC:4061`
- What: the module ran inside Unbound, chrooted in `/var/unbound`. The proxy runs the same module plus a new wire parser and a TLS server as `unbound` with the whole filesystem visible, holding the DoT private key in memory.
- Scenario: any client-reachable flaw in the module, the codec or the TLS stack.
- Consequence: such a flaw yields the `unbound` account on the full filesystem rather than inside the chroot: a loss of containment.
- Sources: A:security:C10 (default; suspicion)
- Cleanup: no

## A60. `--module-dir` is first on `sys.path` for the life of the process, and root is kept unless `--user` is given
- Where: `P/unbound_shim.py:448-456`; `P/pfb_dns_proxy.py:19`, `:686`, `:734-736`
- What: `install()` puts `/var/unbound` at `sys.path[0]` until shutdown; every later import (lazy standard-library imports included) is looked up there first. `--user` defaults to keeping root.
- Scenario: the proxy is started without `--user` (by hand, a future caller, a test harness). Whoever controls the `unbound` account drops `pfb_unbound.py`, `pfb_dnsbl_regex_rules.py` or a file named after a late-imported standard-library module.
- Consequence: code of the `unbound` account runs as root.
- Sources: A:security:C7 (latent; likely)
- Cleanup: no

## A61. The proxy accepts a compressed query name, including a pointer into the header
- Where: `P/dnswire.py:215-227`; `P/pfb_dns_proxy.py:253`, `:260`, `:342`, `:353-360`
- What: the only pointer rule is "strictly backwards", so a name at offset 12 may point into the 12 header bytes, whose ID and flags the client chooses. Unbound's query parser rejects compression in a query name (from memory).
- Scenario: a query whose QNAME is `C0 00` with header bytes chosen to spell labels.
- Consequence: the module logs, counts and answers names that are not valid queries, and the echoed question is built from header bytes. No bypass found: a deferred query goes to Unbound, which answers FORMERR.
- Sources: A:security:C11 (hostile; suspicion)
- Cleanup: no

## A62. The DoT private key is written to a file under the default temp directory and survives a kill
- Where: `P/pfsense_dot.py:102-133`; `P/pfb_dns_proxy.py:724`
- What: the key is written under `tempfile.gettempdir()` (honours `TMPDIR`) so `load_cert_chain` can read it, then unlinked, not overwritten; removed only by the context manager. `DotSettings` (key PEM) also stays referenced by `serve()` for the life of the process although only the port is used afterwards.
- Scenario: every start with `--dot`; KILL from the rc script (`INC:4091`), a crash or power loss inside the window.
- Consequence: key material touches persistent storage where `/tmp` is not a RAM disk; `pfb-dot-*/key.pem` (0600 in a 0700 directory) can be left on disk; key bytes held in memory beyond need.
- Sources: A:external-contracts:15 (supported; suspicion), A:resources:22 (latent; likely), A:security:C14 (latent; suspicion)
- Cleanup: no

## A63. A DoT slot is released at `writer.close()` while the TLS transport can linger up to the shutdown timeout
- Where: `P/pfb_dns_proxy.py:549-554`
- What: closing an asyncio TLS transport waits for the peer's close_notify up to `ssl_shutdown_timeout` (30 s default, from memory); the descriptor outlives the slot.
- Scenario: DoT clients that finish the handshake, go silent and never answer the shutdown.
- Consequence: up to about twice the stated 128 connections hold descriptors and TLS state at once.
- Sources: A:resources:11 (hostile; suspicion)
- Cleanup: no

## A64. The DoT handshake depends on asyncio scheduling internals
- Where: `P/pfb_dns_proxy.py:534-536`
- What: the code relies on the first step of the `client_connected_cb` task running before the transport's first read, and on `StreamWriter.start_tls()` not yielding before it pauses reading. If the ClientHello lands in the `StreamReader` buffer first, `start_tls` waits for bytes already consumed. The comment names the assumption; nothing enforces it.
- Scenario: a different event loop (uvloop), an eager task factory, a later CPython that reorders `connection_made`/`add_reader`, or any `await` added above line 536.
- Consequence: every DoT handshake hangs until the 10 s timeout; DoT is dead while plain DNS works.
- Sources: A:external-contracts:6 (latent; suspicion)
- Cleanup: no

## A65. Closing a writer during a DoT handshake leaves `StreamWriter._transport` as `None`
- Where: `P/pfb_dns_proxy.py:490-491`, `:536`, `:549-552`
- What: `Frontend.stop()` closes the raw transport; `SSLProtocol.connection_lost(None)` resolves the handshake waiter; `loop.start_tls()` returns `_app_transport`, which is `None` by then. The handler then waits 30 s in `readexactly`, and `writer.close()` in `finally` raises `AttributeError`, so `self._clients.discard(writer)` is skipped.
- Scenario: shutdown while a DoT client is mid-handshake.
- Consequence: today a late traceback at shutdown and a handler that outlives `stop()` by 30 s; a permanent slot leak if anything else ever closes a writer mid-handshake.
- Sources: A:external-contracts:7 (latent; suspicion)
- Cleanup: no

## A66. `stop()` does not cancel or await TCP/DoT client handlers; one can call the module after `deinit()`
- Where: `P/pfb_dns_proxy.py:487-503`, `:653-654`, `:759-762`
- What: TCP/DoT handler tasks are not in `_tasks`; `stop()` closes their writers only, and `Server.wait_closed()` is not awaited. `serve` then runs `shutdown(module)`. The handlers are cancelled later by `asyncio.run`. On Python 3.11 `asyncio.wait_for` can swallow a cancellation when its inner future completes in the same loop turn (from memory).
- Scenario: shutdown with a TCP client's forwarded query in flight and Unbound's reply arriving in the same turn; or `serve(stop=...)` used inside a caller-owned loop that keeps running (as the tests do).
- Consequence: the handler calls `module.operate(MODDONE)` after `deinit()` and after the shim removed its builtins: a `NameError` (caught, SERVFAIL plus an error line) or a write into queues whose workers have stopped.
- Sources: A:concurrency:C11 (latent; suspicion), A:sibling-parity:C16 (latent; suspicion), A:state-consistency:C15 (latent; likely)
- Cleanup: no

## A67. An exception in `frontend.stop()` skips task cancellation and `shutdown(module)`
- Where: `P/pfb_dns_proxy.py:487-503`, `:759-762`
- What: `serve()`'s `finally` runs `await frontend.stop()` then `shutdown(module)` with no nesting. In `stop()` the observer `os.unlink` suppresses only `FileNotFoundError` and comes before the task cancellation.
- Scenario: the observer socket cannot be removed at shutdown (permissions changed, read-only file system), or `stop()` is cancelled.
- Consequence: in-flight tasks are not cancelled, `module.deinit()` never runs (queues not drained, threads not stopped), the shim stays installed and `sys.stderr` stays the module's logger, so the explaining traceback is likely lost; exit is non-zero on a normal stop. Also `module.deinit()` raising turns a clean stop into exit 1.
- Sources: A:failure-paths:C14 (latent; likely), A:local-logic:23 (latent; sure), A:resources:13 (latent; sure by reading)
- Cleanup: no

## A68. `_send()`, `_error()` and `_answer()` run outside `resolve()`'s `try`; an encode failure is not a SERVFAIL
- Where: `P/pfb_dns_proxy.py:380-382`, `:406-418`, `:465-468`, `:543-548`
- What: an exception while building the reply (`dnswire.encode` on a name or rdata the module produced, `struct.error` over 65,535 bytes) is not contained. `_tcp_client` catches only `OSError`.
- Scenario: the module hands back a message the encoder rejects. No triggering input found today.
- Consequence: UDP: no reply, one "query task failed" line. TCP/DoT: the connection closes without a reply and the exception goes to asyncio's handler, which logs to `py_error.log`, not the proxy's log.
- Sources: A:failure-paths:C15 (latent; likely), A:local-logic:5 (latent; suspicion)
- Cleanup: no

## A69. A failed query task logs `query task failed: <repr>` with no traceback, client or name
- Where: `P/pfb_dns_proxy.py:463-468`
- What: the line carries only the exception repr.
- Scenario: any unexpected exception in `_UdpServer._handle` outside `resolve`'s own `try`.
- Consequence: the client times out and the operator gets a line that cannot be acted on.
- Sources: A:ui-behaviour:C17 (default; suspicion)
- Cleanup: no

## A70. In module mode every relayed reply must pass the proxy's own parser; a rejected reply becomes SERVFAIL
- Where: `P/pfb_dns_proxy.py:365`, `:377-381`, `:401`; `P/dnswire.py:242-261`
- What: `--no-module` relays the same bytes untouched; module mode parses them first.
- Scenario: any Unbound reply the strict rdata layout check rejects (`rdata length mismatch` for types 2-9, 12, 14, 15 in a non-IN class, or other shapes not anticipated). No concrete rejected reply found.
- Consequence: names that resolve through Unbound directly fail through the proxy; the two modes disagree on the same input.
- Sources: A:internal-interactions:C13 (default; suspicion)
- Cleanup: no

## A71. An RRSIG is attached only when its covered set was seen earlier in the same section
- Where: `P/unbound_shim.py:196-227`
- What: otherwise the RRSIG becomes an rrset of type `RRSIG`, counted in `an_numrrsets`, and it can be first. Unbound attaches signatures regardless of order. Also the minimum TTL is 0 for a message with no records.
- Scenario: a reply in which an RRSIG precedes the record it covers or covers a type absent from the section (a type RRSIG query, a truncated reply, the chase path at `pfb_dns_proxy.py:402` which concatenates the planted CNAME with the chase's answers).
- Consequence: `rep.rrsets[0].rk.type_str` reads `RRSIG` (logged as the answer type) and `an_numrrsets > 1` turns true for a one-set answer, starting the module's CNAME walk (`MOD:7551`); a block by CNAME or a logged address can differ.
- Sources: A:local-logic:12 (latent; suspicion), A:state-consistency:C16 (supported; suspicion)
- Cleanup: no

## A72. `rr_from_text` accepts only `name ttl IN type rdata` with five types; `default_ttl` is never used
- Where: `P/dnswire.py:366-380`; `P/unbound_shim.py:260-285`
- What: Unbound's parser accepts a missing TTL (using `default_ttl`), a missing class and every type.
- Scenario: a module version that appends `"{} IN A {}"` or an MX/PTR/NS record. The shipped module writes only the accepted form today.
- Consequence: `set_return_msg` returns False, the module sets MODULE_ERROR, the client gets SERVFAIL where Unbound would answer.
- Sources: A:local-logic:15 (latent; sure)
- Cleanup: no

## A73. TXT rdata is split with `shlex.split`, which is shell quoting, not zone-file quoting
- Where: `P/dnswire.py:340-344`; `P/unbound_shim.py:273-282`; `MOD:7497-7503`
- What: `\DDD` is not decoded, an apostrophe outside quotes opens a quote, backslashes are consumed, and a string over 255 octets fails instead of becoming a second string. The legacy `python_control` TXT reply embeds the queried name, which with the shim can contain `"`, `'` or `\`.
- Scenario: legacy DNS-TXT control enabled; a loopback client sends `python_control.x"y`, or the control message holds `'`, a backslash or exceeds 255 bytes.
- Consequence: `shlex.split` raises or mis-splits; `set_return_msg` returns False, the module sets MODULE_ERROR and the client gets SERVFAIL (after the command already ran) instead of the TXT; or the text differs from Unbound's.
- Sources: A:internal-interactions:C12 (supported; suspicion), A:local-logic:16 (supported; suspicion), A:sibling-parity:C18 (supported; suspicion)
- Cleanup: no

## A74. `ensure_stderr_sink` tests the directory, and its root handler makes the module's `basicConfig` a no-op
- Where: `P/pfb_dns_proxy.py:104-108`; `MOD:1599-1609`; `INC:12545-12546`
- What: the check is `os.access(LOG_DIR, W_OK)` after the drop to `unbound`. If the directory is not writable by `unbound` but `py_error.log` exists and is (PHP chowns the log files individually), a root handler on `sys.__stderr__` is installed and the module's later `logging.basicConfig(filename=py_error.log)` does nothing.
- Scenario: proxy runs as `--user unbound` on a box where `/var/log/pfblockerng` is root-owned.
- Consequence: module errors stop reaching `py_error.log` (the file the UI log viewer shows) and go to `dns_proxy.log`.
- Sources: A:internal-interactions:C7 (supported; suspicion)
- Cleanup: no

## A75. `ensure_stderr_sink` does not cover a writable directory whose `py_error.log` cannot be opened
- Where: `P/pfb_dns_proxy.py:104-108`; `MOD:1598-1609`
- What: the handler is installed only when the log directory is not writable. `init_standard()` can also end with no handler when the directory is writable but `py_error.log` cannot be opened and is not a regular file.
- Scenario: `py_error.log` is a directory, a dangling link, or on a full file system.
- Consequence: the recursion the function exists to prevent (the logger's last-resort handler writing into the replaced `sys.stderr`) on the first module error message. `T/test_frontend_e2e.py:367` covers the missing-directory case only.
- Sources: A:failure-paths:C19 (latent; suspicion)
- Cleanup: no

## A76. A `caref` that names no `<ca>`, or a loop, ends the DoT chain silently
- Where: `P/pfsense_dot.py:50-59`
- What: the chain walk stops without a log line.
- Scenario: the Resolver's certificate was issued by an intermediate whose CA entry was deleted.
- Consequence: DoT serves an incomplete chain; strict clients fail validation; nothing is logged.
- Sources: A:failure-paths:C23 (supported; sure mechanism)
- Cleanup: no

## A77. A `<ca>` entry with an empty `<crt>` turns DoT off, where the docstring says the chain ends there
- Where: `P/pfsense_dot.py:50-59` (`_ca_chain`, `_decode`)
- What: `_decode` raises `DotConfigError` on empty text.
- Scenario: a certificate whose `caref` names a CA entry without certificate text.
- Consequence: DoT is turned off entirely.
- Sources: A:local-logic:22 (latent; sure)
- Cleanup: no

## A78. The TLS port is not checked against the two loopback ports the proxy reserves, or the Listen Port
- Where: `P/pfsense_dot.py:84-87`; `P/pfb_dns_proxy.py:733`; `INC:12436-12442`
- What: PHP refuses a Listen Port of 5353/5354 but not a TLS port.
- Scenario: Resolver SSL/TLS Listen Port set to 5353 or 5354.
- Consequence: the proxy's DoT listener and Unbound compete for 127.0.0.1:5353 (TCP); whichever loses fails to bind; if the proxy wins, its TCP forwards reach its own DoT listener.
- Sources: A:ui-behaviour:C15 (supported; suspicion)
- Cleanup: no

## A79. While the Resolver is moved, edits to its Network Interfaces or SSL/TLS Service are overwritten on the next apply
- Where: `INC:12479-12486` (PHP, other side of `--dot`)
- What: `active_interface` and `enablessl` are forced without comparing to the snapshot; the help text warns only about Custom options.
- Scenario: proxy on; operator ticks "Enable SSL/TLS Service" or picks interfaces in Services > DNS Resolver and saves.
- Consequence: the next apply sets the interface back to Localhost and deletes `enablessl`; the snapshot keeps the old values, so `--dot` is not added; input lost with no notice.
- Sources: A:ui-behaviour:C16 (supported; likely)
- Cleanup: no

## A80. The daemon gives no readiness signal; the PHP side takes "pid file exists" as started
- Where: `P/pfb_dns_proxy.py:728-736`; `INC:4115-4124`, `INC:13538-13542`
- What: the pid file appears when the wrapper starts, before bind, privilege drop and module boot; `pfb_dns_proxy_await_running()` polls `isvalidpid` only.
- Scenario: apply or reload restarts the proxy; the port is still held, or the module boot fails.
- Consequence: the apply log says "Restarting the DNS proxy ... completed" while the proxy is in a 5 s exit-and-restart loop and serves nothing.
- Sources: A:ui-behaviour:C13 (supported; likely)
- Cleanup: no

## A81. `dns_proxy.log`, the proxy's only output channel, is not in the Log Browser's file list
- Where: `INC:3566`; `src/usr/local/www/pfblockerng/pfblockerng_log.php:76-78`
- What: the list names files one by one and has no `dns_proxy.log`.
- Scenario: any warning or error the proxy prints (skipped address, DoT off, observer off, client limits, no reply from Unbound).
- Consequence: an operator using the GUI never sees the proxy's messages; needs a shell.
- Sources: A:ui-behaviour:C2 (supported; suspicion)
- Cleanup: no

## A82. Proxy log lines carry no time
- Where: `P/unbound_shim.py:78-80`; `INC:4061`
- What: the format is `pfb_dns_proxy <level>: <msg>`; `daemon -o` adds no timestamp (from memory of daemon(8)).
- Scenario: operator reads `dns_proxy.log` after an outage.
- Consequence: cannot tell when an address was skipped, DoT went off or a limit was hit, or order events against `pfblockerng.log`; restart loops produce identical undated lines.
- Sources: A:ui-behaviour:C3 (default; likely)
- Cleanup: no

## A83. IPv6 addresses are printed as `host:port` without brackets
- Where: `P/pfb_dns_proxy.py:225`, `:750`
- What: `::1:53`, `cannot listen on 2001:db8::1:53`.
- Scenario: default install (the rc script always passes `--listen ::1`). Ran with `--listen ::1`: `listening on 127.0.0.1:45393, ::1:45393`.
- Consequence: ambiguous address in every "listening on" and "cannot listen" line.
- Sources: A:ui-behaviour:C10 (supported; sure)
- Cleanup: no

## A84. DoT is bound on every `--listen` address, including one whose plain bind was skipped
- Where: `P/pfb_dns_proxy.py:732-733`
- What: `bind_all(listen, dot.port)` uses `listen`, not the bound list.
- Scenario: an address has port 53 taken by another process but 853 free.
- Consequence: DoT served on an address where plain DNS is not; visible only by comparing the "listening on" entries.
- Sources: A:ui-behaviour:C20 (latent; likely)
- Cleanup: no

## A85. `--no-module` does not "forward every query"
- Where: `P/pfb_dns_proxy.py:18`, `:334-344`, `:687`; issue Modes table
- What: before the `module is None` branch the proxy drops QR packets, answers FORMERR itself for `qdcount != 1` or more than 8 other records, and FORMERR for anything `dnswire.parse` rejects. The long docstring (`:26`) is accurate; the short help and the issue are not.
- Scenario: a query Unbound would answer but the proxy's parser or the 8-record limit rejects.
- Consequence: the proxy makes its own decisions in the mode documented as having none.
- Sources: A:claims-vs-code:C4 (latent; sure)
- Cleanup: no

## A86. `install()` leaves the shim half installed when `os.chdir(module_dir)` fails
- Where: `P/unbound_shim.py:437-449`; `P/pfb_dns_proxy.py:119`
- What: `install()` records `_saved`, injects about 45 names into `builtins` and inserts into `sys.path` before `os.chdir(module_dir)`, all outside the `try` that calls `uninstall()`; `boot()` also calls `install()` before its own `try`.
- Scenario: `--module-dir` does not exist or is not searchable by the dropped user. Ran it: after the failed call `_saved` was set, `builtins.module_qstate` existed, and a second `install()` on a valid directory raised "shim already installed".
- Consequence: in production the process exits (traceback, relaunch loop); in a test session or any in-process retry one failure poisons later boots with a misleading error. `test_install_failure_leaves_nothing_behind` covers only a failing import.
- Sources: A:failure-paths:C7 (latent; sure), A:internal-interactions:C10 (latent; likely), A:local-logic:8 (latent; sure)
- Cleanup: no

## A87. `uninstall()` leaves modules imported from the module dir in `sys.modules`
- Where: `P/unbound_shim.py:437-481`; `P/pfb_dns_proxy.py:130-135`; `MOD:57`; `T/conftest.py:21-25`
- What: `sys.modules["pfb_unbound"]` is restored but `pfb_dnsbl_regex_rules` (and any other module imported from the directory) stays cached under its bare name; a later `install()` from another directory reuses it.
- Scenario: one process boots twice from different module dirs (the test suite does this in every test; the repo-wide conftest imports its own copy first).
- Consequence: the second boot runs the new `pfb_unbound.py` against the first directory's `pfb_dnsbl_regex_rules.py`; a test that passes alone can fail in another order. Production boots once.
- See also: internal-interactions C11 also lists the CWD, logging handlers and daemon threads of entry A88.
- Sources: A:internal-interactions:C11 (latent; likely), A:state-consistency:C13 (latent; likely)
- Cleanup: no

## A88. `boot()`/`shutdown()` do not undo logging handlers, the working directory or already-started threads
- Where: `P/pfb_dns_proxy.py:104-108`, `:111-135`; `P/unbound_shim.py:463-481`; `T/test_frontend_e2e.py:373-381`
- What: `ensure_stderr_sink()` adds a root logging handler that stays; `install()` changes the working directory; `init_standard()`'s `logging.basicConfig(filename=...)` handler stays. After a failed `init_standard()` the threads it started keep running with the injected builtins removed.
- Scenario: a second boot in the same process (tests), or a boot that fails after the watcher threads started.
- Consequence: second boot: `logging.basicConfig` is a no-op, so the error log still goes to the first handler's target. Failed boot: daemon threads raise `NameError` until the process exits.
- Sources: A:state-consistency:C14 (latent; sure)
- Cleanup: no

## A89. Listener sockets not yet handed to asyncio stay open when `serve_listeners()` fails partway
- Where: `P/pfb_dns_proxy.py:479-484`, `:487-503`, `:741-749`
- What: if `start_server` or `create_datagram_endpoint` fails for one listener, `frontend.stop()` closes only sockets already wrapped; the remaining `Listener` sockets (and all DoT listeners when the first call fails) are never closed. The pre-boot failure path at `:737-740` does close them. A non-`OSError` from `serve_observer` stops a proxy that is already serving.
- Scenario: resource exhaustion during start; `start_server` raises for the second address.
- Consequence: in the daemon the process exits and the kernel cleans up; in an embedding or test process the bound sockets leak.
- See also: failure-paths C22 also lists the socket file left after a failed chmod (A90) and the bind-to-chmod window (A54).
- Sources: A:failure-paths:C22 (latent; likely), A:resources:12 (latent; sure by reading)
- Cleanup: no

## A90. On a failure after `bind()` (chmod or endpoint creation) the observer socket file is left behind
- Where: `P/pfb_dns_proxy.py:445-455`
- What: the socket is closed but its file stays.
- Scenario: chmod refused.
- Consequence: stale socket file; the observer's reports get ECONNREFUSED and are dropped silently. The next start replaces it.
- Sources: A:resources:15 (latent; sure by reading)
- Cleanup: no

## A91. `proxy_endpoints()` and `proxyv2.header()` run before the `try`/`finally` in the TCP handler
- Where: `P/pfb_dns_proxy.py:530-532`
- What: the writer is not yet tracked; if either call raises, the writer is never closed. On Python 3.11 asyncio does not close the transport of a handler that died (3.12+ does, from memory). The UDP path has the same calls inside its `try`.
- Scenario: an address `ipaddress` rejects, or a family the code does not expect. No such input found today.
- Consequence: a descriptor leaked per such connection, uncounted by the cap.
- Sources: A:resources:16 (latent; suspicion)
- Cleanup: no

## A92. `udp_inflight` is not decremented for a task cancelled before its first step
- Where: `P/pfb_dns_proxy.py:500-503`, `:565-588`
- What: the counter is incremented in `datagram_received` and decremented in the coroutine's `finally`, which is entered only once the coroutine has started.
- Scenario: `stop()` right after datagrams arrived (only `stop()` cancels tasks today).
- Consequence: the counter stays above zero; harmless at process exit. A `Frontend` stopped and reused starts with slots taken; a future cancel path (per-query deadline) would leak slots until the cap drops every query.
- Sources: A:concurrency:C12 (latent; sure), A:resources:17 (latent; likely), A:state-consistency:C20 (supported; suspicion)
- Cleanup: no

## A93. A bind failure from `socket.gaierror` is reported with `os.strerror()` of an `EAI_*` code
- Where: `P/pfb_dns_proxy.py:201`, `:220-226`
- What: `os.strerror(exc.errno)` is applied to every `OSError`; `gaierror.errno` is an EAI code. On Linux it is negative; on FreeBSD `EAI_NONAME` is 8 (from memory), which reads "Exec format error".
- Scenario: `--listen` with a host name, a malformed address, or a scoped address whose interface does not exist. Ran on Linux: `cannot listen on fe80::1%nosuchif0:0: Unknown error -2`. The PHP side passes only literal unscoped addresses.
- Consequence: the one log line the operator gets states a false cause.
- See also: local-logic 7 part (b) is the `--port` range check of entry A94.
- Sources: A:claims-vs-code:C12 (latent; suspicion), A:failure-paths:C5 (latent; sure Linux, likely FreeBSD), A:local-logic:7 (latent; likely), A:sibling-parity:C13 (latent; sure)
- Cleanup: no

## A94. `--port` has no range check; an out-of-range port is an uncaught `OverflowError`
- Where: `P/pfb_dns_proxy.py:204-239`, `:672-673`, `:689-692`, `:765-771`
- What: argument validation covers `--upstream` only. `OverflowError` is not an `OSError`, so `bind()` re-raises it, and neither `bind_all()` nor `main()` catches it.
- Scenario: `--port 70000` or `--port -1`. Ran it: `OverflowError bind(): port must be 0-65535.` PHP validates the port it passes.
- Consequence: traceback and exit instead of `cannot listen on ...`, then the 5 s relaunch loop.
- See also: sibling-parity C14 also names the unvalidated `--timeout` (A95) and `--listen`.
- Sources: A:failure-paths:C6 (latent; sure), A:sibling-parity:C14 (latent; sure), A:ui-behaviour:C6 (latent; sure)
- Cleanup: no

## A95. `--timeout` is an unvalidated float; `Frontend` is constructed between the two `try` blocks
- Where: `P/pfb_dns_proxy.py:625`, `:647-654`, `:678`, `:741`
- What: `type=float` with no bounds: 0, negative, `nan` and `inf` are accepted. `Frontend(module, parse_hostport(args.upstream), args.timeout)` sits between the two `try` blocks in `serve()`, so if it raises, listeners are not closed and a booted module is not shut down.
- Scenario: `--timeout 0` or negative; `--timeout inf`/`nan`; a caller of `serve()` with an unchecked namespace. Ran `--timeout nan`: accepted, started. The rc script passes no `--timeout`.
- Consequence: with 0 or negative every forwarded query is an instant SERVFAIL logged as "no reply from Unbound" with nothing naming the setting; with `inf` slots never free and all UDP is eventually dropped.
- Sources: A:failure-paths:C21 (latent; sure), A:local-logic:19 (latent; sure), A:resources:21 (latent; sure by reading), A:ui-behaviour:C8 (latent; likely)
- Cleanup: no

## A96. `parse_hostport` accepts strings that are not HOST:PORT
- Where: `P/pfb_dns_proxy.py:179-183`
- What: `rpartition(":")` plus bracket stripping: `"::1"` gives `(":", 1)`, `"[]:53"` gives `("", 53)`, `"[x:53"` gives `("x", 53)`; `not host` is tested before brackets are removed.
- Scenario: `--upstream ::1` (IPv6 loopback without a port).
- Consequence: start succeeds; every forwarded query fails to connect and is answered SERVFAIL, instead of a usage error at start.
- Sources: A:local-logic:6 (latent; sure)
- Cleanup: no

## A97. `--upstream` with a non-ASCII digit port passes `isdigit()` and fails in `int()`
- Where: `P/pfb_dns_proxy.py:179-183`, `:689-692`
- What: `127.0.0.1:²` gives `invalid literal for int() with base 10: '²'` instead of `expected HOST:PORT`.
- Scenario: typo or pasted text. Ran it.
- Consequence: unclear error text; exit 2 as it should be.
- Sources: A:ui-behaviour:C19 (latent; sure)
- Cleanup: no

## A98. `--port 0` is accepted and binds a random port
- Where: `P/pfb_dns_proxy.py:219`, `:673`
- What: no check or help text; tests rely on it.
- Scenario: operator or a script passes `--port 0`. Ran it: `listening on 127.0.0.1:45973`.
- Consequence: the proxy "listens" on a port no client uses; only the `listening on` line shows it.
- Sources: A:ui-behaviour:C7 (latent; sure)
- Cleanup: no

## A99. A wildcard or empty `--listen` is accepted; UDP replies leave from the kernel-chosen source
- Where: `P/pfb_dns_proxy.py:210-213`, `:575-584`, `:672`; `INC:3966-3970`
- What: replies go out with `sendto` on the listening socket and the PROXYv2 destination is the socket's own name. The PHP comment says the proxy cannot serve a wildcard, and PHP never passes one.
- Scenario: `--listen 0.0.0.0`, `::` or `''` by hand on a multi-homed box. Ran `--listen ''`: started, printed `listening on :45392`.
- Consequence: some clients get replies from the wrong source address and discard them; Unbound is told the destination was `0.0.0.0`; no warning.
- Sources: A:local-logic:21 (latent; suspicion), A:ui-behaviour:C9 (latent; sure)
- Cleanup: no

## A100. The TCP and UDP sockets of one listener get different `IPV6_V6ONLY` and `SO_REUSEADDR`
- Where: `P/pfb_dns_proxy.py:204-227`
- What: `socket.create_server(..., family=AF_INET6)` sets `IPV6_V6ONLY` and `SO_REUSEADDR`; the UDP `socket.socket()` gets neither (platform default: Linux 0, FreeBSD 1).
- Scenario: `--listen ::` or `--listen 0.0.0.0 --listen ::` on a host where `v6only` defaults off. PHP never passes a wildcard.
- Consequence: UDP `::` collides with UDP `0.0.0.0` (EADDRINUSE) so the whole `::` listener is skipped, TCP included; or UDP serves v4-mapped clients that TCP on the same address refuses.
- Sources: A:external-contracts:11 (latent; sure), A:sibling-parity:C15 (latent; suspicion)
- Cleanup: no

## A101. A repeated `--listen` address is reported as a bind failure
- Where: `P/pfb_dns_proxy.py:230-239`
- What: `cannot listen on 127.0.0.1:53: Address already in use` although the port is held by the same process.
- Scenario: `--listen 127.0.0.1 --listen 127.0.0.1`. Ran it. PHP removes duplicates (`INC:4010`).
- Consequence: misleading warning.
- Sources: A:ui-behaviour:C11 (latent; sure)
- Cleanup: no

## A102. `--pfsense-config` without `--dot`, and `--module-dir` with `--no-module`, are ignored without a word
- Where: `P/pfb_dns_proxy.py:681-687`, `:724`, `:736`
- What: documented for `--no-module`; not for `--pfsense-config`.
- Scenario: operator passes `--pfsense-config X` and expects DoT.
- Consequence: no DoT, no message.
- Sources: A:ui-behaviour:C18 (latent; sure)
- Cleanup: no

## A103. `--upstream` accepts a host name, resolved per connection or query through the box's resolver, which is this proxy
- Where: `P/pfb_dns_proxy.py:179-183`, `:618-620`, `:647-649`
- What: `open_connection` / `create_datagram_endpoint` call `getaddrinfo` each time.
- Scenario: `--upstream localhost:5353` on a box with a changed hosts lookup order, or any real name. PHP always passes `127.0.0.1`.
- Consequence: each forwarded query waits on a lookup that is itself a forwarded query.
- Sources: A:external-contracts:12 (latent; suspicion)
- Cleanup: no

## A104. The comment "a pointer must point strictly backwards, so a loop is impossible by construction" is false
- Where: `P/dnswire.py:201-202`; `T/test_dnswire.py:178`
- What: a pointer to an earlier label that runs forward into the same pointer is a loop of backward hops only (`01 61 C0 0C` at offset 12). The loop ends because `wire_len` passes 255 or hops pass 127.
- Scenario: a hostile packet with such a name.
- Consequence: none observed beyond a bounded parse and a `WireError`; a later change relaxing the length or hop bound would rely on a property that does not exist.
- Sources: A:claims-vs-code:C9 (hostile; sure)
- Cleanup: no

## A105. The test hang guard raises a one-shot `TimeoutError`, which the code under test catches
- Where: `T/hang_guard.py:19-27`; `P/pfb_dns_proxy.py:377`, `:541`, `:547`, `:626`, `:655`; `T/test_connection_limits.py:101`, `:120`, `:204`, `:238`, `:262`; `T/test_hostile.py:243`
- What: the alarm (`setitimer`, no interval) raises `TimeoutError` from a signal handler in the main thread. `TimeoutError` is an `OSError` and an `Exception`, which the proxy (`except OSError: pass`, `except (TimeoutError, OSError)`, `except Exception`), the observer, asyncio's callback handler and some test helpers catch on purpose.
- Scenario: a test hangs while the interpreter is inside one of those `try` blocks, or while the loop runs a callback, when SIGALRM arrives.
- Consequence: the exception is swallowed as an ordinary network failure, the timer does not fire again, and the hung test stalls the run, or fails with a message naming the wrong cause. The guard's own test proves only a bare `while True` loop.
- Sources: A:concurrency:C19 (supported; suspicion), A:failure-paths:C24 (supported; likely), A:local-logic:17 (latent; likely), A:project-rules:C18 (default; suspicion), A:resources:25 (supported tests; likely), A:test-soundness:C7 (latent; likely)
- Cleanup: no

## A106. The hang guard does not meet the project's watchdog contract
- Where: `T/hang_guard.py:19-31`
- What: `.agents/policy/testing.md` requires an outer watchdog to interrupt and reap owned work and report `STUCK/ENVIRONMENT` distinctly. `hang_guard` raises `TimeoutError("test exceeded N s: hung?")` with no marker and reaps nothing (child proxies, Docker containers, threads); the many `asyncio.wait_for(..., WATCHDOG)` calls fail as a bare `TimeoutError`.
- Scenario: a stuck run.
- Consequence: it is reported like an ordinary failure; a hang cannot be told from a wrong answer.
- Sources: A:project-rules:C6 (default; likely)
- Cleanup: no

## A107. The skip allowlist lists two of the four `NEEDS_ROOT` cases
- Where: `T/test_privilege_drop.py:254-258`; `tests/skip-allowlist.txt:80-81`; `scripts/check_skip_allowlist.py:92`, `:188`, `:191`
- What: the two `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir[nobody]`/`[root]` cases carry the same skip and are not listed; the checker matches ids exactly and also flags allowlisted ids never skipped.
- Scenario: any non-root run followed by the "Skip allowlist" step (the `pytest` CI job); or a root run.
- Consequence: the gate reports two unlisted skips and CI fails for a non-product reason; on a root host the two listed entries are never skipped, so the two environments cannot both be clean.
- Sources: A:test-honesty:24 (default CI; suspicion), A:test-soundness:C1 (default; likely)
- Cleanup: no

## A108. The real privilege-drop tests skip when not root, so CI does not exercise the drop
- Where: `T/test_privilege_drop.py:34-36`, `:206`, `:254`; `tests/skip-allowlist.txt:80-81`; `P/pfb_dns_proxy.py:149-157`
- What: the real-process tests carry `skipif(os.geteuid() != 0)`; the suite's convention elsewhere is "must fail, not skip". What remains in CI is the call-order test with `os.setgroups/setgid/setuid` replaced by recorders and the user `root`.
- Scenario: CI (`runs-on: ubuntu-latest`, no sudo around pytest) and ordinary developer runs.
- Consequence: nothing proves the serving process has the target uid, gid and no supplementary groups, or that files `init_standard()` creates belong to that user; a drop that leaves a group, or a boot that creates root-owned files in `/var/unbound`, ships green. The PR body's evidence does not say which run executed them.
- Sources: A:claims-vs-code:C11 (default; likely), A:test-honesty:23 (default CI; likely)
- Cleanup: no

## A109. The `[root]` parametrization of the real-drop tests passes for a proxy that never drops
- Where: `T/test_privilege_drop.py:206-251`, `:254-266`
- What: it asserts uid/gid 0 and files owned by 0.
- Scenario: a regression that removes the drop.
- Consequence: the `[root]` cases pass; only `[nobody]` can see it, and none run in CI.
- Sources: A:test-soundness:C20 (default; likely)
- Cleanup: no

## A110. A test helper creates a 0777 module directory without the sticky bit and a root-started proxy imports from it
- Where: `T/test_privilege_drop.py:180-193`, `:211-214`
- What: `tempfile.mkdtemp` then `chmod(0o777)`, then `pfb_unbound.py` is copied in; for `[root]` a root process imports it. The directory also leaks when `Popen` raises (it is before the `try`).
- Scenario: on a shared host or CI runner, another local user replaces `pfb_unbound.py` between the copy and the import.
- Consequence: that user's code runs as root (or as the dropped account), and its output decides the test.
- Sources: A:security:C13 (latent; likely), A:test-soundness:C19 (hostile; likely)
- Cleanup: no

## A111. `_interpreter_for` falls back to the host's system Python for the dropped user
- Where: `T/test_privilege_drop.py:161-177`
- What: from `sys.executable` to `shutil.which("python3")` and `/usr/bin/python3`; the project pins Python 3.11 through uv, typically under the invoking user's home, which `nobody` cannot reach.
- Scenario: root run on a host whose uv interpreter sits under `/root`.
- Consequence: the `[nobody]` cases run the proxy under whatever system Python the host has; the verdict depends on the host.
- Sources: A:test-soundness:C15 (supported; likely)
- Cleanup: no

## A112. The `running_proxy` watchdog `Timer(WATCHDOG, child.kill)` is cancelled only in `finally`, after the test body
- Where: `T/frontend_helpers.py:331-349`; `T/test_privilege_drop.py:215-244`; `T/test_dot.py:318-338`
- What: the docstring says it guards only the wait for the listening line; there is no `watchdog.cancel()` once the port is found.
- Scenario: a loaded CI host: start-up plus the body plus shutdown take more than 10 s.
- Consequence: a healthy proxy is SIGKILLed mid-test; `assert child.wait(...) == 0` fails with -9 or the client times out, and the output never says the test's own timer killed it.
- Sources: A:concurrency:C17 (supported; likely), A:test-soundness:C6 (default; likely)
- Cleanup: no

## A113. `monkeypatch.setitem(shim.callbacks, ...)` is undone after the `booted` fixture's teardown
- Where: `T/test_frontend_e2e.py:119`, `:323-324`; victim `T/test_upstream_observer.py:99`
- What: `booted`'s `finally` (`shutdown()`, `uninstall()`, `callbacks.clear()`) runs first; monkeypatch's undo then writes the saved originals back, leaving `shim.callbacks` holding `reply`/`reply_servfail` bound to a shut-down module. Only `test_unbound_shim.py` has an autouse clear.
- Scenario: the same xdist worker runs one of those two tests and then `test_the_observer_registers_the_upstream_response_callback_and_nothing_else` (`assert shim.callbacks == {}`) with no boot in between.
- Consequence: an order-dependent failure that is not a defect.
- Sources: A:test-soundness:C2 (supported; sure mechanism, suspicion rate)
- Cleanup: no

## A114. "Port 0" picks a free TCP port, then binds UDP on the same number, which nothing reserves
- Where: `P/pfb_dns_proxy.py:213-219` as used by `T/frontend_helpers.py:45-67`, `:190-196`; `T/test_privilege_drop.py:153-155`
- What: TCP and UDP port spaces are independent; xdist workers open many ephemeral loopback UDP sockets. `FakeProxyUpstream.__aenter__` also leaves its TCP server open when the UDP bind fails.
- Scenario: a worker binds TCP port P while another holds UDP P on 127.0.0.1 or the wildcard.
- Consequence: `Address already in use` in a fixture of an unrelated test, or `cannot listen` + `no address could be bound`, which exact-stderr tests report as a wrong message.
- Sources: A:test-soundness:C3 (default; likely)
- Cleanup: no

## A115. Probe-then-close "free port" helpers hand out ports used later, under `-n auto` and `--network host`
- Where: `T/dot_helpers.py:23-26`; `T/test_integration_unbound.py:149-152`, `:183`, `:360`, `:419`; `T/test_dot.py:222`, `:247`; `T/test_privilege_drop.py:59`, `:213`, `:260`; `T/test_no_module.py:311`
- What: the port is used later by another process (Docker starts Unbound seconds later on the host network); the probe is TCP only while Unbound binds UDP too.
- Scenario: another worker or the container takes the port between probe and use.
- Consequence: Unbound cannot bind and every test of the module errors; the DoT listener is skipped and `[plain, dot] = await ...` fails to unpack; a "dead upstream" port gains a listener, so the proxy's datagrams land in another test's `FakeProxyUpstream` and both tests give wrong verdicts.
- Sources: A:project-rules:C19 (supported; suspicion), A:test-soundness:C4 (default; likely mechanism, suspicion rate)
- Cleanup: no

## A116. The `busy_port` fixture assumes a port busy on 127.0.0.2 is free on 127.0.0.1 for TCP and UDP
- Where: `T/test_listen_errors.py:36-41`, `:110`, `:127`, `:202`, `:216`
- What: nothing reserves the number on 127.0.0.1.
- Scenario: another worker or loopback user holds TCP or UDP P on 127.0.0.1 or the wildcard. Twice in about forty mutation runs an unrelated test in the file failed and passed on rerun; not reproduced on unmodified code.
- Consequence: `bound == [("127.0.0.1", busy_port)]` fails, or two skip lines instead of one: a failure that is not a defect.
- Sources: A:test-honesty:25 (default shared host; suspicion), A:test-soundness:C5 (default; suspicion)
- Cleanup: no

## A117. Tests assert a 50 ms wall-clock ceiling
- Where: `T/test_hostile.py:38`, `:79-81`, `:90-93`, `:113`
- What: `SLOW = 0.05`; `assert time.perf_counter() - started < SLOW`. `.agents/policy/testing.md` forbids elapsed-wall-clock ceilings as assertions. The process also runs the booted module's polling daemon threads.
- Scenario: a loaded CI runner or `-n auto` worker is descheduled for 50 ms during `dnswire.parse()` or `frontend.resolve()`.
- Consequence: a failure with no product defect; three bomb cases and the 200-pointer case share the ceiling.
- Sources: A:project-rules:C1 (default; sure), A:test-soundness:C8 (default; likely)
- Cleanup: no

## A118. The UDP in-flight cap test is coordinated by real time
- Where: `T/test_hostile.py:146-177`
- What: a real `timeout=0.3` must outlast delivery of all ten datagrams; the loop to four replies polls every 10 ms with no bound of its own (only the 60 s alarm); a fixed `asyncio.sleep(0.3)` then asserts six replies did not arrive. The project rule forbids fixed sleeps as coordination and absence assertions without a drain barrier. `T/test_no_module.py:201-222` does the same job with a barrier.
- Scenario: event-loop stalls of more than 0.3 s on a loaded runner.
- Consequence: the first query times out and frees a slot early, so the forwarded/answered counts or the one-warning count fail without a defect; in the other direction the sleep cannot prove absence; on regression the loop hangs until the alarm.
- Sources: A:concurrency:C18 (supported; suspicion), A:project-rules:C2 (default; sure), A:test-soundness:C9 (default; suspicion)
- Cleanup: no

## A119. A fixed `asyncio.sleep(0.1)` coordinates the upstream-close test
- Where: `T/test_hostile.py:292`
- What: `# let the upstream's close arrive`; the result depends on the FIN arriving within 100 ms, and if it arrives later the proxy still reconnects via the retry path, so the sleep is not what makes the test pass.
- Scenario: slow runner.
- Consequence: coordination by time, against the project rule; the test does not distinguish the two paths.
- Sources: A:project-rules:C3 (default; sure)
- Cleanup: no

## A120. Timeout semantics are tested with real clocks
- Where: `T/test_hostile.py:210`, `:363`, `:386-395`; `T/test_frontend_e2e.py:459`
- What: `TCP_IDLE_TIMEOUT` patched to 0.2 s; `timeout=0.3`; `timeout=0.05`. The project rule asks for controlled clocks/events.
- Scenario: every run.
- Consequence: each run pays real waits; the pattern is the one the rule names. Open: whether a shortened real timeout counts as a "controlled clock".
- Sources: A:project-rules:C4 (default; likely)
- Cleanup: no

## A121. `FakeAuthoritative.delay` is a fixed-time wait used to make two queries overlap
- Where: `T/frontend_helpers.py:131-160`; `T/test_integration_unbound.py:218-227`
- What: `threading.Timer`, `AUTHORITATIVE_DELAY = 0.3`.
- Scenario: on a slow runner the second query arrives after the first reply left.
- Consequence: the concurrency case passes or fails for timing reasons.
- Sources: A:project-rules:C5 (default; likely)
- Cleanup: no

## A122. The default `pytest` run now needs a Docker daemon, a network image build and the `openssl` CLI
- Where: `T/test_integration_unbound.py:43-49`, `:140-146`, `:173-203`; `T/test_unbound_clause_shape.py:82-104`; `T/dot_helpers.py:35`; `pyproject.toml` (`-n auto`); `.github/workflows/test.yml` (`timeout-minutes: 20`)
- What: the integration tests sit in the default `testpaths` and fail (by design, not skip) without Docker. Module-scoped fixtures are per xdist worker, so each worker runs check-then-build (concurrent identical builds, each up to `BUILD_TIMEOUT = 900` s) and starts up to two host-network containers. Project policy says tools run on the host with no container; no toolchain doc lists Docker or `openssl`.
- Scenario: a seat or runner without Docker or network, a registry rate limit, a mirror outage, cold builds on a small runner.
- Consequence: about 60 tests error for a reason outside the change; the 20 min job budget can be exhausted by image builds alone.
- See also: project-rules C11 also names the unpinned image of entry A123.
- Sources: A:project-rules:C11 (default; likely), A:test-soundness:C11 (default; likely)
- Cleanup: no

## A123. The Unbound under test is an unpinned image under a fixed local tag
- Where: `T/test_integration_unbound.py:43-49`, `:177-180`; `T/test_unbound_clause_shape.py:85-88`
- What: `debian:trixie-slim` + `apt-get install unbound python3-unbound`, built only when the tag is absent; no version assertion. Expectations are pinned to one version ("Unbound 1.26.1", `SIGNATURES`, `retried`, the exact socket set).
- Scenario: CI builds a fresh image each run; a developer host keeps the first image it built even after `DOCKERFILE` changes.
- Consequence: the verdict differs between hosts and days for the same commit: a Debian point update turns CI red with no diff, a stale local image keeps its old verdict.
- Sources: A:test-soundness:C10 (default; likely)
- Cleanup: no

## A124. `FakeAuthoritative`'s responder thread has no exception handling
- Where: `T/frontend_helpers.py:146-161`
- What: any datagram `FakeUnbound.answer` cannot handle (unparseable, no question) kills the daemon thread silently.
- Scenario: Unbound, or a stray datagram from a reused port, sends such a packet once.
- Consequence: every later test of the module (module-scoped fixture) fails at a 10 s watchdog with nothing naming the dead responder.
- Sources: A:test-soundness:C12 (latent; likely)
- Cleanup: no

## A125. Test containers are removed only by the fixture's `finally`
- Where: `T/test_integration_unbound.py:189-203`; `T/test_unbound_clause_shape.py:81-105`
- What: between a successful `docker run -d` and the `try`, `LogTail(name)` can raise; a killed worker leaves `--rm -d` containers running (host network, bound port); `subprocess.TimeoutExpired` from `docker run` skips `authoritative.close()`. No name-prefix sweep at start.
- Scenario: Docker hiccup, interrupted run (CI timeout, xdist crash, SIGKILL).
- Consequence: running Unbound containers, a `docker logs -f` child, a thread and sockets accumulate on a shared host.
- See also: resources 26 also names the `free_port()` race of entry A115.
- Sources: A:resources:26 (latent tests; likely), A:test-soundness:C13 (latent; likely)
- Cleanup: no

## A126. Unix socket paths in tests are absolute under `tmp_path` and can exceed `sun_path`
- Where: `T/test_upstream_observer.py:328`, `:344`, `:362`; `T/test_integration_unbound.py:168-170`, `:237`
- What: `sun_path` holds 107 bytes on Linux; `/tmp/pytest-of-<user>/pytest-N/popen-gwNN/<test name>0/observer.sock` is already about 90.
- Scenario: long `TMPDIR`, `--basetemp` or user name.
- Consequence: `OSError: AF_UNIX path too long` in tests that are about something else.
- Sources: A:test-soundness:C14 (supported; suspicion)
- Cleanup: no

## A127. Tests that boot the real module do not isolate `/var/log/pfblockerng`
- Where: `T/test_dot.py:308-342`; `T/test_privilege_drop.py:205-251`; `T/conftest.py:38-50`; `MOD:1611-1624`
- What: in-process, `init_standard()` still runs its "validate write access" loop, which renames `dnsbl.log`, `dns_reply.log`, `unified.log` there when not writable; child processes get the real `pfb_log` and `py_error.log`.
- Scenario: the suite runs on a host that has that directory (a pfSense-like dev box).
- Consequence: files outside the test's tree are written or renamed, and the verdict differs from CI, where the directory is absent.
- Sources: A:test-soundness:C16 (supported; suspicion)
- Cleanup: no

## A128. The nested pytest in the hang-guard test inherits the outer environment
- Where: `T/test_hostile.py:243-256`
- What: `PYTEST_ADDOPTS` is inherited and config discovery walks up from `tmp_path`; `-o addopts=` clears only the ini value; the subprocess has a 30 s timeout.
- Scenario: outer run started with `PYTEST_ADDOPTS` (extra plugins, `-n`), a basetemp inside a tree with its own pytest config, or a loaded runner.
- Consequence: return code or searched text differs, or `TimeoutExpired`: failures that are not defects.
- Sources: A:test-soundness:C17 (supported; suspicion)
- Cleanup: no

## A129. `RunningUnbound.zone` is the module-level `AUTHORITATIVE` dict, shared and never cleaned
- Where: `T/test_integration_unbound.py:58-68`, `:162`, `:463`
- What: both Unbound fixtures share it; tests add names to it, to `verdicts` and to `queries` and never remove them.
- Scenario: any later test in the worker.
- Consequence: state outlives the test; harmless today only because every added name is a fresh uuid.
- Sources: A:test-soundness:C18 (latent; suspicion)
- Cleanup: no

## A130. Test-harness faults with no wrong verdict named (reporter's closing row)
- Where: `T/test_connection_limits.py:221-242`; `T/frontend_helpers.py:100-126`, `:345`; `T/dot_helpers.py:38-45`; `T/test_unbound_clause_shape.py:70`, `:94`; `T/test_listen_errors.py:30`, `:100`, `:205-212`, `:221-230`; `T/test_no_module.py:102`; `T/test_privilege_drop.py:127`, `:140`, `:155`; `T/test_dot.py:265-287`; `T/test_hostile.py:186-201`; `T/conftest.py:17`
- What, one line each: no `try/finally`, so on failure `frontend.stop()` never runs (`test_connection_limits.py:221-242`). `assert child.wait(...) == 0` and a raising body never show the child's stderr (`frontend_helpers.py:345`). An `openssl` failure shows the command line, not OpenSSL's message (LibreSSL has no `-addext`). `_docker("exec", ...)` return code unchecked: a dead container reads as "loopback sockets: []". Exact equality on all of stderr fails on any extra line (`-X dev`, `PYTHONWARNINGS`, `PYTHONASYNCIODEBUG`). `203.0.113.9` is "not on this box" only while `net.ipv4.ip_nonlocal_bind` is 0; `127.0.0.2/5/6/7/9` as sources need Linux's whole-/8 loopback. `127.0.0.1:9` as "nothing listens" is assumed, though no test needs the refusal today. "TLSv1.2"/"TLSv1.3" depend on the host's OpenSSL `MinProtocol`. `--sysctl net.ipv6.conf.all.disable_ipv6=0` fails on hosts booted with IPv6 off; `-v ...:/conf:ro` of a 0700 tmp dir fails with userns-remap or SELinux. The EMFILE stand-in keys on `kwargs.get("remote_addr") == ("127.0.0.1", 9)`. `FakeUnbound` answers any absent name/type with NXDOMAIN and never returns an OPT or SOA. `sys.path.insert(0, PROTO_DIR)` and helper modules stay in the worker for the session.
- Scenario: host or environment differs from the CI shape, or a test fails for another reason.
- Consequence: failures that are not defects, or a failing test that does not say why.
- Sources: A:test-soundness:C21 (default; sure)
- Cleanup: no

## A131. The only test against a real Unbound does not have the appliance's shape
- Where: `T/test_integration_unbound.py:70-96`
- What: Unbound runs with `chroot: ""`, `username: ""`, `directory: "/conf"`, IPv4 only, in Docker on Linux with whatever Unbound the image holds. The appliance runs it chrooted in `/var/unbound` as `unbound`, with `::1@5353` too.
- Scenario: n/a (test gap). `tests/smoke/test_smoke_dns_proxy.py` may cover some of it (not read).
- Consequence: no evidence for: the relative socket name resolving to the same directory inside and outside the chroot, the 0600 socket being writable by the Unbound user, PROXYv2 from an IPv6 client to the IPv4 upstream, FreeBSD's Unix-datagram limits.
- Sources: A:external-contracts:13 (supported; suspicion)
- Cleanup: no

## A132. Tests bind `127.0.0.2` and expect `EADDRINUSE`, which holds only on Linux
- Where: `T/test_listen_errors.py:101`, `:134`, `:153`
- What: all of 127/8 is local only on Linux; on FreeBSD and macOS `127.0.0.2` is not configured and bind gives `EADDRNOTAVAIL`.
- Scenario: running the file on FreeBSD or macOS (the brief says tests run on Linux and CI).
- Consequence: those tests fail for a reason unrelated to the code.
- Sources: A:external-contracts:14 (latent; likely)
- Cleanup: no

## A133. `FakeProxyUpstream(silent=True)` silences only UDP; its TCP handler always answers
- Where: `T/frontend_helpers.py:204-217`, `:231-232`
- What: `silent` is honoured only by the UDP side.
- Scenario: a test that wants a silent upstream and queries over TCP or DoT.
- Consequence: that test would pass or fail for the wrong reason.
- Sources: A:local-logic:18 (latent; suspicion)
- Cleanup: no

## A134. Test gap: release of a UDP in-flight slot is not pinned
- Where: `P/pfb_dns_proxy.py:585-586`; `T/test_hostile.py:146`; `T/test_no_module.py:200`
- What: a mutation removing `udp_inflight -= 1` survived. Both cap tests send one burst and stop; no test sends a query after earlier ones finished with a small cap.
- Scenario: a regression that leaks slots.
- Consequence: after 512 UDP queries the proxy drops every UDP query for good with one log line; LAN DNS is down until restart; the suite stays green.
- Sources: A:test-honesty:1 (default; sure)
- Cleanup: no

## A135. Test gap: the UDP overload warning re-arm is not pinned; DoT and SIGINT twins of TCP tests are missing
- Where: `P/pfb_dns_proxy.py:567-571`, `:587-588`; `T/test_connection_limits.py:221`, `:250`; `T/test_hostile.py:146`, `:209`; `T/test_no_module.py:310`
- What: a mutation that never resets `udp_overloaded` survived; the TCP twin has a test, UDP has none. "A client that stops reading loses its connection" and the idle timeout are pinned for plain TCP, not DoT. SIGTERM shutdown is pinned, SIGINT is not.
- Scenario: a regression in the UDP re-arm or in DoT write back-pressure.
- Consequence: only the first flood in the process lifetime is logged and the suite stays green.
- Sources: A:sibling-parity:C23 (supported; likely), A:test-honesty:2 (supported; sure)
- Cleanup: no

## A136. Test gap: the default caps 512 (UDP) and 128 (TCP/DoT) are not pinned
- Where: `P/pfb_dns_proxy.py:89-90`, `:303-304`, `:741`
- What: mutations `MAX_UDP_INFLIGHT = 5` and `MAX_TCP_CLIENTS = 1` survived. Every cap test passes its own small cap; `serve()` never passes one. The two timeouts have value tests; the caps do not.
- Scenario: a changed default ships.
- Consequence: the second concurrent TCP or DoT client is closed at accept, or UDP drops under ordinary load.
- Sources: A:test-honesty:3 (default; sure)
- Cleanup: no

## A137. Test gap: the timeout on the TCP hop to Unbound is not pinned
- Where: `P/pfb_dns_proxy.py:647-654`; `T/frontend_helpers.py:231`; `T/test_frontend_e2e.py:456`
- What: mutations removing the timeout on the two reads and on connect survived. No test has an Unbound that accepts TCP and does not answer; "silence is a SERVFAIL" is proven for UDP alone.
- Scenario: a regression removing those timeouts; Unbound stalls.
- Consequence: each TCP and DoT client waits forever and holds one of the 128 slots, so the TCP side fills and stops accepting.
- Sources: A:test-honesty:4 (default; sure)
- Cleanup: no

## A138. Test gap: `--timeout` reaching the frontend, and its default of 5 s, are not pinned
- Where: `P/pfb_dns_proxy.py:678`, `:741`; `T/test_frontend_e2e.py:392`
- What: mutations (`args.timeout` not passed; default 500) survived. Tests through `serve()` or the real process use an upstream that answers or a closed port; `test_cli_defaults_match_the_documented_contract` omits `timeout`.
- Scenario: a regression in the wiring or default.
- Consequence: the operator's `--timeout` is ignored, or clients wait minutes for a SERVFAIL.
- Sources: A:test-honesty:5 (supported; sure)
- Cleanup: no

## A139. Test gap: fast failure when Unbound's port is closed is not pinned
- Where: `P/pfb_dns_proxy.py:608-610` (`_ReplyCatcher.error_received`); `T/test_no_module.py:310`; `T/test_privilege_drop.py:254`
- What: a mutation removing the handler body survived: dead-upstream tests still get SERVFAIL after the 5 s timeout, inside the 10 s watchdog.
- Scenario: a regression there; Unbound restarts.
- Consequence: every UDP query holds its slot and socket for the full timeout; the 512 slots fill and queries are dropped instead of answered SERVFAIL.
- Sources: A:test-honesty:6 (supported; sure)
- Cleanup: no

## A140. Test gap: no test binds, serves or queries an IPv6 listener
- Where: `P/pfb_dns_proxy.py:210`, `:526-530`, `:578`; `T/test_frontend_e2e.py:395`; `T/test_listen_errors.py:101-104`; `INC:3554`, `INC:4037`
- What: a mutation forcing `family = AF_INET` survived. `::1` appears only in argument parsing and pure-function tests of `proxy_endpoints` and `proxyv2.header`. Unpinned with it: 4-tuple socket addresses sliced with `[:2]`, the INET6 PROXYv2 header on a real socket, scope ids from a real link-local peer. Production always passes `--listen ::1` plus every global IPv6 address.
- Scenario: a defect in v6 binding or serving.
- Consequence: every IPv6 `--listen` address is skipped with "cannot listen" (or exit 1 when only IPv6 is given) and IPv6 clients lose DNS, with the suite green.
- Sources: A:sibling-parity:C22 (default; sure), A:test-honesty:7 (supported; sure)
- Cleanup: no

## A141. Test gap: header bits and EDNS of proxy-built replies are not pinned
- Where: `P/pfb_dns_proxy.py:245-260`; `T/test_frontend_e2e.py:95`, `:101`, `:208`, `:227`; `T/test_hostile.py:106`
- What: mutations survived: `_error` without RA and without the CD copy, `_error` never echoing an OPT, `_answer` without AA and without the CD copy. Error-reply tests assert id, rcode, QR and RD only; the one EDNS assertion checks an OPT is present, not its DO bit or size; no test query sets CD.
- Scenario: a regression in those bits.
- Consequence: SERVFAIL and FORMERR go out with RA clear and no OPT to an EDNS client (some stubs retry or downgrade), CD not copied back, AA lost from a block answer.
- Sources: A:test-honesty:8 (default; sure for RA, CD, OPT, AA; suspicion for DO)
- Cleanup: no

## A142. Test gap: NXDOMAIN staying in the reply flags rather than `return_rcode` is unpinned outside Docker
- Where: `P/pfb_dns_proxy.py:366-370`
- What: a mutation treating NXDOMAIN like SERVFAIL/REFUSED survived. No non-Docker test forwards a nonexistent name with the module booted and looks at what the module logged or returned.
- Scenario: a regression there.
- Consequence: the module's MODDONE pass and reply callback see rcode 3 as an error rcode, so reply logging and counters for nonexistent names differ from Unbound-hosted mode.
- Sources: A:test-honesty:9 (default; sure unpinned, suspicion consequence)
- Cleanup: no

## A143. Test gap: the observer's non-blocking send is not pinned
- Where: `P/pfb_upstream_observer.py:51`; `T/test_upstream_observer.py:122`
- What: a mutation leaving the socket blocking survived. The test covers a missing and a stale socket file (both fail at once on a blocking socket too), not a proxy that is bound and not reading.
- Scenario: a regression; the proxy is stopped, stuck or slower than upstream traffic and its receive queue fills.
- Consequence: Unbound's worker blocks in `sendto` for every upstream response, so the Resolver stops answering every client.
- Sources: A:test-honesty:10 (supported; sure)
- Cleanup: no

## A144. Test gap: the observer's warn-once latch is not pinned
- Where: `P/pfb_upstream_observer.py:95-98`; `T/test_upstream_observer.py:134`
- What: a mutation never setting `_warned` survived; the test makes one failing call and asserts one warning.
- Scenario: a regression; a response the observer cannot describe.
- Consequence: one Unbound log line per upstream response, at query rate.
- Sources: A:test-honesty:11 (supported; sure)
- Cleanup: no

## A145. Test gap: the observer's `reply_list is None` guard is not pinned
- Where: `P/pfb_upstream_observer.py:83-85`; `T/test_upstream_observer.py:222`
- What: a mutation removing the guard survived; the proxy side is tested with `client=""`, the observer side is never given `reply_list = None`.
- Scenario: queries Unbound makes with no waiting client (prefetch, internal).
- Consequence: the report is lost and replaced by the once-only warning, so those upstream blocks are never logged.
- Sources: A:test-honesty:12 (supported; sure)
- Cleanup: no

## A146. Test gap: two report checks are unpinned, and two `MALFORMED` cases cannot fail
- Where: `P/pfb_dns_proxy.py:275`, `:283`; `T/test_upstream_observer.py:259-260`, `:268`
- What: mutations accepting an empty `qname` and skipping the option-code range check survived. `MALFORMED` has no empty-qname case. The cases "option code not a number" and "option code out of range" replace `opts` with a single bad option, removing the EDE15 option that makes the report an upstream block, so `_upstream_blocks(...) == []` holds whether or not the report is refused.
- Scenario: a report with a non-numeric or oversized option code.
- Consequence: it reaches the module; `int(o.code)` raises there and writes a stderr line per report instead of the single "malformed" warning.
- Sources: A:test-honesty:13 (hostile/latent; sure)
- Cleanup: no

## A147. Test gap: "a TCP client that never reads is dropped" passes for another reason
- Where: `P/pfb_dns_proxy.py:546`; `T/test_hostile.py:209`
- What: a mutation deleting the `drain()` line survived. The test sets `TCP_IDLE_TIMEOUT = 0.2`, which also bounds the next `readexactly(2)`; the client sends nothing more, so the read timeout closes the connection either way. It pins "a drain has a deadline", not "the reply is drained at all".
- Scenario: a regression removing the drain; a client keeps sending queries and never reads.
- Consequence: the proxy buffers replies without limit.
- Sources: A:test-honesty:14 (hostile; sure)
- Cleanup: no

## A148. Test gap: closing the per-client Unbound connection when the client goes is not pinned
- Where: `P/pfb_dns_proxy.py:549-551`
- What: a mutation removing `upstream.close()` survived; tests count upstream connections opened, never those still open.
- Scenario: a regression there.
- Consequence: one leaked descriptor and one held Unbound TCP slot per client connection that ever forwarded a query.
- Sources: A:test-honesty:15 (default; sure)
- Cleanup: no

## A149. Test gap: a module whose `init_standard()` returns False stopping the start is not pinned
- Where: `P/pfb_dns_proxy.py:121-126`
- What: a mutation ignoring the return value survived. No test makes `init_standard` fail or raise, so the `RuntimeError`, the `shim.uninstall()` and the stderr restore on that path are unexecuted.
- Scenario: a regression there.
- Consequence: the proxy serves with a module that did not initialise: names are not blocked, or every query is a SERVFAIL, with no exit for the supervisor to act on.
- Sources: A:test-honesty:16 (supported; sure)
- Cleanup: no

## A150. Test gap: `module.deinit()` running at shutdown is not pinned
- Where: `P/pfb_dns_proxy.py:130-135`
- What: a mutation removing the call survived. Tests assert the shim is uninstalled, stderr restored and exit 0 on SIGTERM; none observes `deinit`.
- Scenario: a regression there.
- Consequence: the module's threads and queues are not stopped or flushed on every stop or restart; buffered counters and log rows are lost.
- Sources: A:test-honesty:17 (default; sure unpinned, likely consequence)
- Cleanup: no

## A151. Test gap: RRs of one owner and type forming one rrset is not pinned
- Where: `P/unbound_shim.py:217-226`; `MOD:3539`, `:7263`, `:7545`
- What: a mutation making every RR its own rrset survived; every fixture answer has one RR per owner and type.
- Scenario: a regression; a name with several A or AAAA records.
- Consequence: the module is shown a different structure from Unbound's, so its reply log and CNAME checks act on wrong counts.
- Sources: A:test-honesty:18 (default; sure unpinned, suspicion consequence)
- Cleanup: no

## A152. Test gap: `rep.ttl` being the minimum TTL is not pinned
- Where: `P/unbound_shim.py:227`; `T/test_unbound_shim.py:230`; `MOD:2750`
- What: a `max` mutation survived; the one assertion has a single RR.
- Scenario: a regression there.
- Consequence: the TTL the module logs for a multi-record answer is wrong.
- Sources: A:test-honesty:19 (default; sure unpinned, suspicion consequence)
- Cleanup: no

## A153. Test gap: a failed UDP bind closing the TCP socket already bound is not pinned
- Where: `P/pfb_dns_proxy.py:220-222`
- What: a mutation removing the cleanup survived. The occupant in every "port in use" test is a TCP listener, so `create_server` fails first and `opened` is empty.
- Scenario: a regression; only the UDP port is taken (another DNS daemon on UDP 53).
- Consequence: the skipped address keeps a listening TCP socket nobody accepts from: clients connect and hang, while the log says the address was skipped.
- Sources: A:test-honesty:20 (supported; sure)
- Cleanup: no

## A154. Test gap: an unparseable chase reply being a SERVFAIL is not pinned
- Where: `P/pfb_dns_proxy.py:401`; `T/test_frontend_e2e.py:248`
- What: a mutation swallowing `WireError` in the chase survived; only the first forward has that test.
- Scenario: a regression; garbage from Unbound during a SafeSearch chase.
- Consequence: the module's baked address is returned instead of an error.
- Sources: A:test-honesty:21 (supported; sure)
- Cleanup: no

## A155. Test gap: the chase's fresh random id is not pinned
- Where: `P/pfb_dns_proxy.py:399`, `:605`; `T/test_safesearch.py:144`
- What: a mutation fixing the id at 0 survived; the test named "...the chase is a fresh recursive one" asserts flags, question and OPT, not the id.
- Scenario: a regression there.
- Consequence: every chase carries id 0, and the UDP reply matcher accepts any datagram with those two bytes.
- Sources: A:test-honesty:22 (hostile; sure unpinned)
- Cleanup: no

## A156. A test name says the block answer "clears RD"; the code copies RD and RD=1 is never checked
- Where: `T/test_frontend_e2e.py:95-98`; `P/pfb_dns_proxy.py:258`
- What: the test sends `rd=False` and asserts RD is 0, which is "RD copied"; with RD=1 the reply has RD=1.
- Scenario: a regression that always clears (or always sets) RD on block answers.
- Consequence: it passes this test in one of the two directions; the name states a different behaviour.
- Sources: A:claims-vs-code:C10 (default; sure)
- Cleanup: no

## A157. Test gap: no test forces the overlaps the shutdown and restart code must handle
- Where: `T/` as a whole
- What: not forced by any test: `stop()` with a TCP or UDP query in flight, a timeout on a reused upstream connection, a second instance on one module dir, TERM during boot, an observer report racing the reply of the same query, an Unbound restart under queries.
- Scenario: a regression in any of those paths.
- Consequence: it passes the suite.
- Sources: A:concurrency:C20 (supported; sure)
- Cleanup: no

## A158. Failure-path tests assert less than their names claim, and several failure paths have none
- Where: `T/test_hostile.py:179-204`; `T/test_no_module.py:93`; `T/test_listen_errors.py:180`; `T/test_frontend_e2e.py:227-262`
- What: "...is one log line" tests send one query, so they cannot fail if the code logs per query. The DoT-off test covers two `DotConfigError` causes and no `OSError`. No test covers: the chase with a silent upstream, the silent non-QUERY forward, a timeout on a reused upstream connection, `stop()` or `deinit()` raising, `install()` on a missing directory, a module boot failure through `main()`.
- Scenario: the defects of entries A1, A2, A7, A29, A31, A38, A67, A86.
- Consequence: they pass the suite.
- Sources: A:failure-paths:C25 (supported; sure)
- Cleanup: no

## A159. Failure of `forward` is pinned unevenly across its four call sites
- Where: `T/test_frontend_e2e.py:192-205`, `:227-233`, `:456-467`; `T/test_no_module.py:93-102`; `T/test_safesearch.py:199`
- What: the warning line is asserted only for the no-module path; the module WAIT path asserts rcode only; the opcode path and the chase have no silent-upstream assertion on the log, the opcode path none at all. Silence over the TCP upstream (`_TcpUpstream` returning None) is pinned for no path.
- Scenario: a regression that drops the WAIT-path warning, or changes the opcode or chase behaviour on silence.
- Consequence: the suite stays green.
- Sources: A:sibling-parity:C21 (default; sure)
- Cleanup: no

## A160. A test has no assertion; its only oracle is a watchdog timeout
- Where: `T/test_hostile.py:209-237`
- What: `scenario()` returns `rest` and the test discards it (`asyncio.run(scenario())  # a server that never closes fails at the watchdog`); line 227 opens the connection with no guard. Project rule: every test carries an assertion that fails on regression.
- Scenario: a regression in closing a client that stops reading.
- Consequence: it shows as a 10 s timeout, not an assertion with expected vs actual.
- Sources: A:project-rules:C7 (default; likely)
- Cleanup: no

## A161. Two shim tests have no assertion (execute-only)
- Where: `T/test_unbound_shim.py:151-152`, `:180-181`
- What: `test_firing_a_kind_nobody_registered_is_a_no_op` and `test_firing_query_response_with_nobody_registered_is_a_no_op` only call the function.
- Scenario: a regression that fires some other callback.
- Consequence: it passes; the tests fail only if the call raises.
- Sources: A:project-rules:C8 (default; sure)
- Cleanup: no

## A162. Unpinned behaviours for which the reporter names no user-visible defect (closing row)
- Where: `P/pfb_dns_proxy.py:283`, `:378`, `:395`, `:398`, `:490-491`, `:500-503`, `:655-658`, `:750`, `:756`; `P/pfsense_dot.py:101`; `P/unbound_shim.py:223-224`, `:256`, `:481`; `P/dnswire.py:131-140`, `:158-171`, `:255-260`; `P/pfb_upstream_observer.py:52-56`, `:60-67`; `T/test_dot.py:169`, `:346`; `T/test_unbound_shim.py:62`
- What, one line each (surviving mutations or untested paths): the `log_err` on a module exception and on a restart without a planted CNAME. The chase copying `planted.qinfo.qclass`. A failed fresh upstream connection not being retried. `stop()` closing client connections and cancelling tasks. SIGINT handling. The `(DoT)` marker in the "listening on" line (asserted only as absent). `context.minimum_version == TLSv1_2` holds with the line deleted; no test offers TLS 1.1 and expects refusal. CD cleared in `DnsMsg.from_message`. RRSIGs kept after the RRs when records interleave. `uninstall()` clearing `callbacks`. "fixed rdata field overruns rdata" and "rdata length mismatch". `\DDD` above 255, a dangling escape and backslash escaping in a label. Observer socket creation failure, a refused registration, `deinit` closing the socket and `inform_super`. `len(opt) == 2` tested with one element only, not three. The shim constants are compared with the repository's own stub, not with Unbound, and names the stub lacks are skipped silently.
- Scenario: a regression in any of those.
- Consequence: it passes the suite.
- Sources: A:test-honesty:closing-row (unrated; unrated)
- Cleanup: no

## A163. `pfb_upstream_observer.py` lacks `from __future__ import annotations` and type hints
- Where: `P/pfb_upstream_observer.py:24`, `:47`, `:60`, `:66`, `:70`, `:80`, `:95`
- What: `.agents/context/lang-python.md` requires the import and type hints on new functions. `init_standard`, `deinit`, `inform_super`, `operate`, `relay_upstream_response` have neither parameter nor return annotations; `# noqa: BLE001` at line 95 names a rule the project does not select. Ruff and mypy do not catch it.
- Scenario: n/a (rule).
- Consequence: one new module out of step with the project rule and the other five.
- Sources: A:project-rules:C9 (default; sure)
- Cleanup: no

## A164. `tests/dns_proxy/` has no `__init__.py`, so the strict `tests.*` mypy override may not bind it
- Where: `T/` (directory); `pyproject.toml` `[[tool.mypy.overrides]] module = "tests.*"`
- What: every other test directory is a package. Without `__init__.py` mypy names these modules `test_hostile`, `conftest`, ..., outside `tests.*`. `dnswire`, `pfb_dns_proxy`, `unbound_shim` are also not on `mypy_path`, so they resolve to `Any`.
- Scenario: an untyped def added to a test file.
- Consequence: `disallow_untyped_defs` would not catch it. Every def is annotated today.
- Sources: A:project-rules:C12 (supported; suspicion)
- Cleanup: no

## A165. Compound boolean assertions print a bare `False` on failure
- Where: `T/test_hostile.py:110`, `:123`, `:203`, `:256`; `T/test_dot.py:168`, `:257`, `:347`; `T/test_listen_errors.py:171`, `:194`, `:197`; `T/test_frontend_e2e.py:108`, `:172`, `:245`, `:430`
- What: the project rule requires expected vs actual on failure. `assert (len(reply) == 12 and dnswire.parse(reply).rcode == 1) is formerr` prints `assert False is True`.
- Scenario: any of those assertions fails.
- Consequence: the failure output does not say what differed.
- Sources: A:project-rules:C13 (default; likely)
- Cleanup: no

## A166. Mode values are carried as free strings where the project rule asks for `Enum`/`Literal`
- Where: `P/unbound_shim.py:74-75`, `:78`, `:95-107`, `:346`; `P/pfb_dns_proxy.py:411-413`
- What: the callback kind (`"reply"`, `"reply_servfail"`, `"query_response"`) and the log level are `str` keys in five places.
- Scenario: a typo in a kind.
- Consequence: a silent no-op, because `callbacks.get(kind)` returns `None`.
- Sources: A:project-rules:C15 (default; suspicion)
- Cleanup: no

## A167. Mid-code docstrings exceed the 3-line comment budget, some carrying design rationale
- Where: `P/pfb_dns_proxy.py:385-391`, `:713-721`; `P/unbound_shim.py:359-360` and others
- What: the project rule sets a 3-line default and puts rationale in ADRs; function-contract facts are exempt.
- Scenario: n/a (rule).
- Consequence: depends on how much of each docstring is contract.
- Sources: A:project-rules:C16 (default; suspicion)
- Cleanup: no

## A168. The whole `--no-module` mode has no production user
- Where: `P/pfb_dns_proxy.py:18`, `:25-28`, `:300`, `:323`, `:347-352`, `:687`, `:736`, `:745`, `:761`; `T/test_no_module.py`; `T/test_integration_unbound.py:383` onward; `T/test_privilege_drop.py:94`
- What: the only launcher never passes the flag. Removable: the flag, the `module is None` branches, the `assert module is not None`, the docstring paragraph, `test_no_module.py` and the no-module sections of two other test files (about 20 production and 400 test lines). The alternative is wiring the launcher (entry A22).
- Scenario: n/a.
- Consequence: unused code and tests.
- Sources: A:cleanup:C1 (n/a; sure)
- Cleanup: yes

## A169. `max_udp_inflight` and `max_tcp_clients` constructor parameters exist only for tests
- Where: `P/pfb_dns_proxy.py:303-304`, `:309-310`, `:741`
- What: `serve()` never passes them; tests already monkeypatch module constants for the timeouts. About 6 lines; two ways of overriding a limit instead of one.
- Scenario: n/a.
- Consequence: a production seam with no production caller.
- Sources: A:cleanup:C2 (n/a; sure)
- Cleanup: yes

## A170. `serve(stop=, on_ready=)` and `main(argv)` parameters are always left at their defaults in production
- Where: `P/pfb_dns_proxy.py:707-712`, `:752-757`, `:765`
- What: passed only by tests (six files); the subprocess helper `frontend_helpers.running_proxy` already exists. About 10 production lines; a conventional seam.
- Scenario: n/a.
- Consequence: test-only parameters in production code.
- Sources: A:cleanup:C3 (n/a; sure)
- Cleanup: yes

## A171. Save-and-restore of `builtins`, `sys.modules`, `sys.path` and `sys.stderr` serves no production need
- Where: `P/unbound_shim.py:424-434`, `:440-446`, `:457-459`, `:463-481`; `P/pfb_dns_proxy.py:111`, `:116-118`, `:123-126`, `:133-135`
- What: production boots once and exits after `shutdown()`; restoring matters only when several boots share one interpreter (pytest). `install()` could be "inject, chdir, import" and `uninstall()`, `_Saved`, `_MISSING` and the stderr bookkeeping deleted (about 45 lines), with a test fixture restoring state.
- Scenario: n/a.
- Consequence: over-built teardown.
- Sources: A:cleanup:C4 (n/a; sure)
- Cleanup: yes

## A172. The shim injects names into `builtins` that the hosted module never reads; three are not in the stub
- Where: `P/unbound_shim.py:44-51`, `:62`, `:66-70`, `:383-388`, `__all__`; `stubs/python/unboundmodule.py`; `MOD:75-78`, `:107`, `:7300-7632`
- What: `PKT_AA`, `PKT_TC`, `PKT_CD`, `PKT_AD`, `sec_status_bogus`, `sec_status_secure`, `sec_status_unchecked` occur 0 times in `pfb_unbound.py`; `MODULE_WAIT_SUBQUERY` and `sec_status_indeterminate` only in the `TYPE_CHECKING` import. The project rule says injected symbols are declared once in the stub; `PKT_AD`, `PKT_CD`, `PKT_TC` are absent from it.
- Scenario: a module line that starts using one of the three.
- Consequence: about 20 removable lines (9 constants, 9 `__all__` entries, 4 `_PKT_WIRE` rows); the stub and the shim disagree on the injected set, so such a line type-checks nowhere.
- Sources: A:cleanup:C5 (n/a; sure), A:project-rules:C10 (default; sure)
- Cleanup: yes

## A173. Shim fields and properties are written or defined and never read in production
- Where: `P/unbound_shim.py:128-131`, `:159`, `:163-165`, `:174-176`, `:187-189`, `:210-216`, `:261-271`, `:292-294`, `:322-323`, `:327`, `:329`; `P/pfb_dns_proxy.py:289`, `:354`
- What: `rrsig_count`, `rr_ttl`, `ns_numrrsets`, `ar_numrrsets`, `rrset_count`, `query_info.qname`, `qclass_str`, `default_ttl`, `.question`, `.additional`, `ReplyAddr.port`, `module_env.cfg`, `.worker`, `query_flags` have 0 occurrences in `pfb_unbound.py`; `client_port` is `0` at both call sites. Tests read some. About 25-30 lines. Open: a `getattr` reach, and whether the RRSIG attach branch has a reader.
- Scenario: n/a.
- Consequence: unread code.
- Sources: A:cleanup:C6 (n/a; likely)
- Cleanup: yes

## A174. `ExtState` is a 16-slot wrapper class where one slot is used
- Where: `P/unbound_shim.py:72`, `:308-316`; `P/pfb_dns_proxy.py:324-325`
- What: every access is index `MODULE_ID` (0); `self.ext_state = [0]` would do (about 10 lines).
- Scenario: n/a.
- Consequence: over-built.
- Sources: A:cleanup:C7 (n/a; likely)
- Cleanup: yes

## A175. `RRSets.__getitem__` is a list subclass for one behaviour whose need is unproven
- Where: `P/unbound_shim.py:145-151`; `MOD:2735-2742`
- What: it returns `None` past the end and also overrides slices for no reader. The module's `rrsets[0]` reads are guarded by truthiness.
- Scenario: n/a. Open: whether `MOD:2735` runs for replies with zero rrsets.
- Consequence: possibly over-built.
- Sources: A:cleanup:C8 (n/a; likely)
- Cleanup: yes

## A176. `TYPE_SRV`, `Message.opcode` and `make_opt(udp_size=)` are unused
- Where: `P/dnswire.py:31`, `:118-120`, `:123`; `P/pfb_dns_proxy.py:247`, `:337`
- What: `TYPE_SRV` and `Message.opcode` are used only in tests; `resolve()` recomputes the opcode by hand; the single `make_opt` caller never passes `udp_size`. About 6 lines.
- Scenario: n/a.
- Consequence: unused units.
- Sources: A:cleanup:C9 (n/a; sure)
- Cleanup: yes

## A177. The same RR type, class and rcode numbers are defined two and three times
- Where: `P/unbound_shim.py:29-40`, `:53-54`; `P/dnswire.py:22-33`; `P/pfb_dns_proxy.py:86-87`, `:409-416`; `stubs/python/unboundmodule.py:79-147`
- What: `dnswire.TYPE_*` vs `shim.RR_TYPE_*`; `CLASS_IN` vs `RR_CLASS_IN`; rcodes split between proxy and shim, so `resolve()` mixes `RCODE_SERVFAIL` and `shim.RCODE_NOERROR`; a third copy in the stub.
- Scenario: n/a.
- Consequence: about 15 lines and a place where copies can drift.
- Sources: A:cleanup:C10 (n/a; sure)
- Cleanup: yes

## A178. Label serialisation is written three times
- Where: `P/dnswire.py:190`, `:253`, `:313-325`
- What: `encode_name()` and `_expand_rdata()` carry the same join; `put_name()` in `encode()` writes labels a third way.
- Scenario: n/a.
- Consequence: duplicated code.
- Sources: A:cleanup:C11 (n/a; sure)
- Cleanup: yes

## A179. Handling for a dual-stack wildcard listener that production does not create
- Where: `P/pfb_dns_proxy.py:163-176`; `P/proxyv2.py:15-16`
- What: the launcher passes explicit addresses only and TCP sockets are v6-only, so neither an IPv4-mapped peer nor a peer of the other family can appear; the family-mismatch `ValueError` in `proxyv2.header` is then unreachable. Open: whether `pfb_dns_proxy_listen()` ever emits `::` or `0.0.0.0`.
- Scenario: `--listen ::` by hand only.
- Consequence: about 10 lines for a case that does not occur where the code runs.
- Sources: A:cleanup:C12 (n/a; likely)
- Cleanup: yes

## A180. `pfsense_dot.py` re-implements in Python what the PHP side and pfSense already do
- Where: `P/pfsense_dot.py` (whole, 114 lines); `P/pfb_dns_proxy.py:17`, `:680-685`; `T/dot_helpers.py`; most of `T/test_dot.py`; `INC:4040-4043`
- What: finding the Resolver's certificate, walking the CA chain, defaulting `tlsport` to 853. `--pfsense-config` is always its default. A smaller construction: the launcher passes `--dot-port N --dot-cert FILE --dot-key FILE` and the proxy keeps only `server_context`. Open: whether key material on disk for the proxy's lifetime is acceptable, and whether a restart-free reload is planned.
- Scenario: n/a.
- Consequence: roughly 90 production lines plus XML, base64, chain walk and temp directory handling that may be avoidable.
- Sources: A:cleanup:C13 (n/a; suspicion)
- Cleanup: yes

## A181. CLI options and generality no caller uses, and `--upstream` parsed twice
- Where: `P/pfb_dns_proxy.py:11-12`, `:15`, `:179-183`, `:674-678`, `:690`, `:741`
- What: the launcher never passes `--timeout` and always passes the defaults for `--upstream` and `--module-dir`. `parse_hostport` accepts `[v6]:port` brackets although the upstream is always `127.0.0.1:port`; `parse_args` validates and discards the result and `serve()` parses again; `Frontend.__init__` repeats the `5.0` default.
- Scenario: n/a.
- Consequence: about 8 removable lines.
- Sources: A:cleanup:C14 (n/a; sure)
- Cleanup: yes

## A182. The same pure derivation is run more than once on the same input
- Where: `P/pfsense_dot.py:86`; `P/pfb_dns_proxy.py:181-183`, `:467-468`, `:690`, `:741`; `P/unbound_shim.py:217`, `:220`; `P/dnswire.py:358-360`
- What: project rule "normalize once". `int(port)` twice in one expression; `parse_hostport(args.upstream)` validated and discarded then recomputed; `task.exception()` twice; the rrset key tuple built twice; `rest.strip()` repeated in each record handler. No behaviour difference found.
- Scenario: n/a.
- Consequence: clarity rule only.
- Sources: A:project-rules:C14 (default; suspicion)
- Cleanup: yes

## A183. `ensure_stderr_sink` guards a missing or unwritable log directory that the docstring says exists on pfSense
- Where: `P/pfb_dns_proxy.py:84`, `:104-108`
- What: the scenario is a development or CI host. If it cannot occur where the proxy runs, the function, its constant and two tests go (about 8 production lines). Open: owner and mode of `/var/log/pfblockerng` on an installed system.
- Scenario: n/a.
- Consequence: possibly unneeded code.
- Sources: A:cleanup:C15 (n/a; suspicion)
- Cleanup: yes

## A184. Test helpers are copied between files although shared helper modules exist
- Where: `quiet_boot` (`T/test_upstream_observer.py:377`, `T/test_listen_errors.py:51`); `_Collector` (`T/test_hostile.py:138`, `T/test_no_module.py:62`); `_framed` (`T/test_connection_limits.py:83`, `T/test_no_module.py:58`); `_answers` (`T/test_frontend_e2e.py:54`, `T/test_safesearch.py:105`, variant `T/test_integration_unbound.py:246`); `_resolve` (three files); `_hdr` (`T/test_hostile.py:41`, `T/test_dnswire.py:15`); the `serve(args, stop=stop, on_ready=ready.set_result)` harness block in six files
- What: about 80-100 duplicated test lines; a harness fix (for example the "serve() ended before it was ready" handling only `test_listen_errors.py:74-78` has) does not reach every copy.
- Scenario: n/a.
- Consequence: duplicated helpers.
- Sources: A:cleanup:C16 (n/a; sure)
- Cleanup: yes

## A185. Text and names left from the prototype: issue #3512, "pfB-DNS", `PROTO_DIR`
- Where: `P/pfb_dns_proxy.py:1`, `:18`, `:671`; `T/test_no_module.py:1`; `T/test_integration_unbound.py:383`; `T/frontend_constants.py:13`
- What: the module docstring and argparse description name issue #3512 while the PR fixes #3515; "pfB-DNS" appears in docstrings but in no shipped setting or UI text; the shipped directory is still `PROTO_DIR` in tests (15 uses).
- Scenario: `--help`.
- Consequence: `--help` and the docstring point at the prototype issue; cosmetic.
- Sources: A:claims-vs-code:C18 (default; sure), A:cleanup:C18 (n/a; sure)
- Cleanup: yes

## A186. The type-name table may be larger than its readers need
- Where: `P/dnswire.py:35-57`; `P/pfb_dns_proxy.py:350`, `:362`
- What: 21 entries; readers are two warnings, `query_info.qtype_str` and `RRSetKey.type_str` (compared against a handful of names). Trimming saves a few lines; the names also reach log rows, so the author likely keeps it. (Entry A36 claims the opposite: the table is too small.)
- Scenario: n/a.
- Consequence: possibly unused entries.
- Sources: A:cleanup:C19 (n/a; suspicion)
- Cleanup: yes

## A187. One socket name is defined in two files with only comments linking them
- Where: `P/pfb_dns_proxy.py:92-94` (`OBSERVER_SOCKET`); `P/pfb_upstream_observer.py:41` (`SOCKET`)
- What: the observer runs inside Unbound and cannot import the proxy, so the duplication is forced; a one-line test asserting equality would replace the two comments. Not checked whether one exists.
- Scenario: n/a.
- Consequence: the two constants can drift.
- Sources: A:cleanup:C20 (n/a; sure)
- Cleanup: yes

## A188. The same behaviour is asserted twice under one test name, against a fake and a real Unbound
- Where: `T/test_frontend_e2e.py:176`; `T/test_integration_unbound.py:302` (`test_cname_chain_reaching_a_blocked_name_gets_the_block_answer`)
- What: both send `alias.example.` and assert the VIP answer and one `dnsbl.log` row. Possibly intended layering.
- Scenario: n/a.
- Consequence: if the integration file always runs in CI, the fake-based copy adds nothing.
- Sources: A:cleanup:C21 (n/a; suspicion)
- Cleanup: yes

## Counts

Raw candidates read, run A, per lens:

| Lens | Raw candidates |
|---|---|
| claims-vs-code | 18 |
| cleanup | 21 |
| concurrency | 20 |
| external-contracts | 16 |
| failure-paths | 26 |
| internal-interactions | 13 |
| local-logic | 23 |
| project-rules | 19 |
| resources | 27 |
| security | 14 |
| sibling-parity | 23 |
| state-consistency | 20 |
| test-honesty | 26 (25 numbered + the unnumbered closing row, cited as `closing-row`) |
| test-soundness | 21 |
| ui-behaviour | 20 |
| **Total** | **307** |

Distinct entries: 188 (A1-A188), of which 21 are cleanup entries (A168-A188).

Check: every raw candidate appears in exactly one entry's `Sources` line (script-verified: 307 expected, 307 found, none missing, none twice).
