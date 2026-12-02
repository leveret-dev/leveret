# Claims to test

Target: pfBlockerNG/pfBlockerNG#3517, Python part, head `8ce115ea`. Each entry is an unproven statement. A bare `:N` location continues the file named before it. Order: loss if real and ignored, then reach.

## M1. The module answers before Unbound's access control sees the client
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:353-359`, `:380-382`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977-4015`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:353-382`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:406-418`; `tests/dns_proxy/test_integration_unbound.py:291-294`
- What is wrong: inside Unbound the module ran only for queries that passed `access-control`. In the proxy the module decides first for every query; Unbound's ACL applies only to queries the module defers (via the PROXYv2 source). No ACL exists in the proxy. Further detail: `resolve` runs the module's NEW pass for every parsed query and answers from it; Unbound's `access-control` only sees queries that are forwarded. Inside Unbound the ACL runs before the module chain.
- Scenario: a host outside the Resolver's ACL (routed or VPN subnet, explicit `deny`/`refuse`, WAN with port 53 allowed in) sends `A blocked.example`. The proxy returns the sinkhole or NXDOMAIN; an unblocked name gets REFUSED or nothing from Unbound. Further detail: a client that Unbound refuses or denies (network outside the ACL; with `active_interface` "all" the proxy binds every address, WAN included, `src/usr/local/pkg/pfblockerng/pfblockerng.inc:3984`) asks a DNSBL-listed name, a SafeSearch name, a noAAAA name or `python_control.*`.
- Consequence: an excluded party can enumerate block-list membership, gets SafeSearch and block answers, writes `dnsbl.log`, counters and the reply database with its own or a spoofed address, and uses the box as a UDP responder. Further detail: it gets the sinkhole / NXDOMAIN / SafeSearch answer instead of REFUSED or silence, can enumerate the block list and learn the DNSBL VIP; a `dnsbl.log` row and counters are written for it. For a SafeSearch CNAME name the refused reply still reaches the redirect and the baked address is served. A relayed REFUSED also fires the `reply` callback and a MODDONE log row, so refused clients now appear in `dns_reply.log`. The only test of a refused client asks an allowed (forwarded) name.

## M2. One source can fill all 512 UDP in-flight slots; each unanswered query holds a slot for 5 s
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:89`, `:565-573`, `:613-629`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:89`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:565-573`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:613-629`
- What is wrong: the UDP cap is global, checked before the module decides, with no per-client share. A slot is held until Unbound answers or `--timeout` (5 s) passes, 10 s with a CNAME chase. `udp_inflight` is decremented only after `resolve` returns. Further detail: `datagram_received` drops when `udp_inflight >= 512` before `resolve` runs. Each forwarded query holds its slot (and one socket) until Unbound answers or `--timeout` (5 s; 10 s with a SafeSearch chase). No per-source accounting, no eviction of old slow queries.
- Scenario: about 103 queries per second that Unbound does not answer within 5 s (one LAN host, spoofed sources, names under a dead zone, a denied source, unanswered non-QUERY opcodes, or every host during a WAN outage). Further detail: about 103 queries per second for names Unbound answers slowly or never (unresponsive zone, forwarder down, Unbound silent during a reload, a source Unbound's ACL denies); one LAN host suffices and UDP sources can be spoofed.
- Consequence: every other UDP query is silently dropped, including ones the module would answer itself and ones Unbound would answer at once from cache. Unbound alone evicts slow queries for new ones (jostle); the proxy has no such policy. Further detail: every client's UDP queries are dropped (silence, not SERVFAIL), including names the module would answer locally with no upstream and names Unbound would answer from cache; one log line for the whole episode. Unbound alone has a larger per-thread table with jostle replacement, and cache hits took no slot.

## M3. A DoT temp-file failure exits the whole proxy instead of turning DoT off
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:100-110`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:696-704`, `:765-771`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:696-704`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:724`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:765-771`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:97-114`
- What is wrong: `_dot_setup()` catches only `DotConfigError`. `server_context()` wraps only `load_cert_chain` in `except OSError`; `ssl.SSLContext()`, `tempfile.TemporaryDirectory()`, `os.open`, the PEM write and the directory cleanup raise plain `OSError` that nothing converts. The docstring (`pfb_dns_proxy.py:44-46`) and the PR body say a DoT configuration error keeps the plain listeners up. Further detail: `_dot_setup` catches only `DotConfigError`; `server_context` wraps only `load_cert_chain`. An `OSError` from `tempfile.TemporaryDirectory`, `os.open`, the PEM write or the directory cleanup escapes `_dot_setup` (which runs before `serve()`'s `try`) and `main()` (which catches only `DropError`/`ListenError`).
- Scenario: `--dot` on and the temp directory full, read-only, missing, or `TMPDIR` unwritable. Ran with `tempfile.tempdir` at a missing directory: `_dot_setup` raised `FileNotFoundError` instead of returning `(None, None)`. Further detail: `--dot` with `/tmp` full, read-only or missing (pfSense RAM disk full), or `TMPDIR` unusable.
- Consequence: traceback before anything binds, exit, relaunch every 5 s; plain LAN DNS down for as long as the temp directory is unusable. `tests/dns_proxy/test_listen_errors.py:180` covers only two `DotConfigError` cases. Further detail: traceback, exit 1, `daemon -r -R 5` relaunches every 5 s for ever with LAN DNS down; the docstrings (`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:37-39`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:44-46`) say DoT trouble keeps the plain listeners up and that the proxy "exits 1 only when no address binds". Tests exercise only `DotConfigError`. (Also: a failing module boot also exits non-zero after binding; see M5.)

## M4. One source can hold all 128 TCP/DoT slots
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:85`, `:90-91`, `:523-554`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:90`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:85`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:523-555`
- What is wrong: the cap is global, shared by plain TCP and DoT on every address, with no per-client share and no connection lifetime limit. A slot is held 30 s idle (40 s for DoT: 10 s handshake plus 30 s), or forever with 2 bytes or one query every under 30 s. Further detail: `len(self._clients) >= max_tcp_clients` is the only admission test. The idle timer is per `readexactly` (30 s for the length, another 30 s for the body), restarted by every frame; a zero-length frame (`\x00\x00`) is accepted (`resolve(b"")` returns None, loop continues) and resets it. A DoT handshake holds a slot 10 s. No adaptive shortening when nearly full.
- Scenario: one host opens 128 connections and keeps them alive or reopens them (about 4 connections per second), or 128 TCP connects to a DoT port that never handshake. Further detail: one host opens 128 connections and sends nothing, one byte, or 2 bytes every 29 s; on DoT it stalls the handshake and reconnects.
- Consequence: every further TCP and DoT client is closed at accept. DoT-only clients lose DNS; UDP clients lose TCP fallback. Unbound shortens idle timeouts as slots fill; the proxy does not. Further detail: TCP and DoT are closed at accept for everyone else, indefinitely: DoT-only clients (Android Private DNS) lose DNS, UDP clients lose the TCP fallback for truncated answers. Cost to the sender: 128 sockets.

## M5. A module that cannot boot ends the proxy; LAN DNS stays down in a relaunch loop
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:114-127`, `:736-740`, `:765-771`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:449-453`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:765-771`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:114-127`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:736`
- What is wrong: `main()` handles only `DropError` and `ListenError`. A boot failure (`pfb_unbound.py` or its ini missing or unreadable by `unbound`, import error, `init_standard()` false or raising, `chdir` failing) is an uncaught exception: traceback, exit. There is no forward-only fallback, although DoT and observer failures degrade and keep serving, and `--no-module` shows the proxy can serve without the module. The reason is a raw traceback, not the documented `pfb_dns_proxy: <reason>` line. Further detail: a module that fails to import, `init_standard()` returning False (`RuntimeError("pfb_unbound.init_standard() failed")`), a missing module directory, or an observer/listener error after boot is not caught.
- Scenario: `/var/unbound/pfb_unbound.py` missing or failing to initialise after an upgrade or partial sync, while the Resolver is moved off port 53. Ran `--module-dir /nonexistent`: `FileNotFoundError` traceback. Further detail: broken or absent `pfb_unbound.py`/ini in `/var/unbound` (package upgrade, before the first DNSBL build).
- Consequence: Unbound no longer listens on 53; the proxy binds, fails and exits every 5 s under `daemon -r -R 5`, appending a traceback each time. LAN DNS is fully down, not merely unfiltered. Queries queued in the bound sockets are lost at each attempt. Further detail: a traceback every 5 s in the unrotated `dns_proxy.log`, for ever, with DNS down; for `init_standard()` False the text does not say which registration failed. Each relaunch re-reads the lists.

## M6. Unbound's deliberate silence becomes a SERVFAIL from the proxy
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:347-352`, `:360-363`, `:380-382`, `:567-573`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:349-351`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:361-363`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:613-627`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:642-659`
- What is wrong: silence from Unbound is turned into a SERVFAIL reply and a warning line after `--timeout`. Unbound stays silent on purpose for `access-control: ... deny` and when `ip-ratelimit` drops a query. Nothing in the proxy tells "denied" from "down". Further detail: silence from Unbound is treated as a failure. In Unbound's contract silence is a deliberate outcome: `access-control ... deny` drops, as do IP rate limiting and overload. The proxy cannot tell a drop from an outage.
- Scenario: packets from (or spoofed as) a source in a denied network, or a rate-limited client, at about 100 queries per second. Further detail: a client in a `deny` netblock or over `ip-ratelimit` sends queries for names the module defers; or a spoofed-source flood arrives from such a range.
- Consequence: the box answers sources the admin told it never to answer (reflection toward spoofed victims, confirmation a resolver is there); each packet holds a UDP slot for 5 s and writes a log line, so all UDP service can be dropped for every client. Further detail: each query gets a SERVFAIL where Unbound alone sent nothing (reflection towards spoofed sources; the box is discoverable as a resolver), writes one "no reply from Unbound" line and a `servfail` row/counter in the module, and holds an in-flight slot for the full 5 s (feeds M2).

## M7. An address that cannot be bound at start is skipped for the life of the process
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:230-239`, `:729-733`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977-3980`, `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4131-4144`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:230-239`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:729-733`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977-3981`, `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4131-4144`
- What is wrong: `bind_all` skips a failing address with one warning and nothing retries. Loopback always binds, so the process stays up, the supervisor does not relaunch it and `pfb_dns_proxy_running()` reports healthy. The PHP side restarts the proxy only when the rc script text changes, and the address list is unchanged. Further detail: `bind_all()` logs one warning and skips the address for the life of the process. `daemon -r` restarts only on exit; `pfb_dns_proxy_ensure_running()` restarts only when the process is dead or the rc text changed, and the address is already in the rc text.
- Scenario: the proxy starts before an address is usable (DHCP, PPPoE, VPN, late VLAN, CARP VIP not yet configured, tentative IPv6 address, interface flap, port 53 still held by the Unbound being moved). The address appears later. Further detail: the proxy starts while a configured address is not yet usable: boot before DHCP/PPPoE/VPN has its address, a CARP/alias VIP not yet up, an IPv6 address still tentative (DAD), Unbound not yet off the port during a Resolver restart. Loopback always binds, so the process stays up. The address appears seconds later.
- Consequence: clients using that address get no DNS (UDP, TCP, DoT) until someone restarts the service. The only trace is one line in `dns_proxy.log`. Further detail: clients on that address get no DNS until a manual restart or an unrelated full reload; Unbound no longer listens there either. Service status shows running; the only trace is one warning in `dns_proxy.log`. With the module inside Unbound, pfSense re-ran Unbound on interface events.

## M8. Per-query log lines have no bound, and `dns_proxy.log` is not rotated
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:350`, `:362`, `:378`, `:468`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:78-80`, `:355`, `:367`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4061`, `src/usr/local/pkg/pfblockerng/pfblockerng.inc:3566`, `src/usr/local/pkg/pfblockerng/pfblockerng.inc:5259-5331`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:350`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:362`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:377-379`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:465-468`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:621`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:78-80`, `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:354-355`, `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:366-367`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:3566`, `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4061` (`daemon -o /var/log/pfblockerng/dns_proxy.log`), `pfb_log_mgmt()` `src/usr/local/pkg/pfblockerng/pfblockerng.inc:5273-5285`
- What is wrong: overload and malformed-report messages are limited to one per burst, but `no reply from Unbound for NAME TYPE` (one per unanswered query), a full traceback per module exception, `query task failed` and `inplace callback ... failed` are unthrottled. `daemon -o` appends them to `/var/log/pfblockerng/dns_proxy.log`, which appears in no trim or rotation code. The comment at `pfb_dns_proxy.py:621` says "the caller says so once". Further detail: "no reply from Unbound for NAME TYPE" is written per query; `traceback.format_exc()` is written per query whose module pass or reply parse raises; one error line per failing inplace callback or query task. The overload lines are once per burst and the malformed-report line once, so the pattern is known. The comment at `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:621` says "the caller says so once". `dns_proxy.log` is not in `pfb_log_mgmt()`'s list nor in any newsyslog entry in the checkout.
- Scenario: Unbound down, restarting or slow (every DNSBL apply restarts it), or a client asking names that take over 5 s: 512 slots / 5 s is about 100 lines per second, each up to about 1 KiB of escaped name. Further detail: Unbound is down or restarting (pfSense restarts it on many events; ICMP refusal makes `_forward_udp` return at once, so the rate is the client query rate, about 80-100 KiB/s at 1,000 retries/s); or Unbound returns replies the codec rejects; or a client sends names that make the module raise (for example a label with invalid UTF-8, `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:181`); or descriptor exhaustion with 512 queries in flight.
- Consequence: up to megabytes per minute into `/var/log`, often a small RAM disk on pfSense, until it is full and other logging breaks; a LAN client can drive the rate. `tests/dns_proxy/test_no_module.py:93` and `tests/dns_proxy/test_hostile.py:179` assert "one warning" after exactly one query, so they pin no bound. Further detail: `/var/log` (often a RAM disk) fills; other pfBlockerNG logs and services stop writing; `daemon -o` keeps the file open. Lines carry client-chosen names. `tests/dns_proxy/test_hostile.py:179` and `tests/dns_proxy/test_no_module.py:93` pin one line for one query only.

## M9. The module decides before Unbound's local zones, local data and cache
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:353-359`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:7513-7670` (only `.in-addr.arpa` skipped at `src/usr/local/pkg/pfblockerng/pfb_unbound.py:7532`); `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:353-360`
- What is wrong: inside Unbound, local-zone and local-data answers (host overrides, DHCP-registered names, the LAN domain) and cache hits are served before the python module runs. In the proxy the module decides first for every query and only deferred queries reach Unbound. Further detail: inside Unbound, local-data answers (pfSense Host Overrides, DHCP registrations, domain overrides) are given before the module chain; in the proxy the module decides first.
- Scenario: a host override or local-data name that also matches a DNSBL feed, a user regex, IDN mode, noAAAA, SafeSearch, or whose TLD is not in the TLD-Allow list (`lan`, `home.arpa`, `ip6.arpa` PTR names). Further detail: a Host Override exists for a name that a feed, TLD block, regex rule, noAAAA or SafeSearch also matches.
- Consequence: the name is sinkholed, NXDOMAIN or NODATA although the Resolver holds a local answer that used to win. With TLD-Allow on, every local-domain host can stop resolving once the proxy is enabled. `tests/dns_proxy/test_integration_unbound.py:291` pins REFUSED only for a name the module allows. Further detail: the client gets the block / SafeSearch / NODATA answer; the override is ignored. Unbound's ordering is from memory.

## M10. The proxy admits 128 TCP/DoT clients, each with its own Unbound connection; Unbound serves far fewer
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:90`, `:531`, `:632-659`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:12488-12494`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:90`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:531`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:632-664`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:12488-12490`
- What is wrong: each client connection keeps its own Unbound TCP connection for its whole life. Unbound's limit is `incoming-num-tcp` (10 by default, also pfSense's, from memory); the clause the PR writes does not raise it. Further detail: every client connection opens a TCP connection to Unbound on its first forwarded query and keeps it for the client connection's life. Unbound allocates `incoming-num-tcp` buffers per thread (default 10; pfSense writes it from "Incoming TCP Buffers") and shortens `tcp-idle-timeout` once half are used; nothing in the checkout raises it.
- Scenario: more TCP/DoT clients with a connection open than Unbound has TCP slots (for example 30 phones using DoT). Further detail: more long-lived TCP/DoT clients than Unbound has TCP slots (a dozen phones with Private DNS on a 1-thread box, or one host), each after one forwarded query.
- Consequence: the kernel completes the connect, Unbound never reads, the proxy waits 5 s and answers SERVFAIL with a log line; reused upstream connections are closed under clients. The real cap is Unbound's and the failure is a timeout, not a refusal. Further detail: the next client's upstream connect sits in Unbound's backlog, the read times out, SERVFAIL after 5 s per query with a "no reply from Unbound" line each, although the proxy shows free slots; or connections churn as Unbound closes them early. Unbound alone refused at accept or queued.

## M11. Every proxy restart discards in-flight work and leaves the port unheld between stop and bind
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:487-503`, `:575-588`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:13538-13542`
- What is wrong: on stop, UDP tasks are cancelled without an answer and TCP/DoT connections are closed. Between the old process's exit and the new bind nothing holds the port.
- Scenario: any DNSBL reload that is not a zero-downtime swap restarts the proxy (`src/usr/local/pkg/pfblockerng/pfblockerng.inc:13540`); rc stop polls once per second, then Python start, then module boot.
- Consequence: each reload drops in-flight queries and refuses or loses new ones for the stop plus start interval; both Unbound and the proxy now restart in sequence.

## M12. The DoT certificate and TLS port are read once at start; a change never restarts the proxy
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:696-704`, `:724`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:61-87`, `:97-114`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4040`, `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4131-4144`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:696-704`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:724`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:62-87`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:97-114`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4040-4043`, `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4131-4144`; PR body "Known limits"
- What is wrong: the TLS context and DoT port come from `config.xml` once. The rc script holds only `--dot --pfsense-config ...`, so a certificate or `tlsport` change does not change its text, and `pfb_dns_proxy_ensure_running()` restarts only on a text change. Further detail: `_dot_setup` reads `config.xml` and builds the TLS context once; the temporary PEM files are deleted. The rc script carries only `--dot --pfsense-config`, so a renewed certificate (ACME, same refid), another `sslcertref`, an edited CA or a changed `tlsport` leaves the rc text identical and `pfb_dns_proxy_ensure_running()` does not restart. No hook from a Resolver save or ACME action to `pfb_dns_proxy_restart()` was found.
- Scenario: the Resolver's certificate is renewed (ACME) or replaced, or the admin changes the TLS port. Further detail: the Resolver certificate is renewed or replaced, or the TLS port changed, while the proxy runs.
- Consequence: DoT keeps serving the old certificate until an unrelated restart; once it expires strict DoT clients (Android Private DNS) lose DNS. A changed port: the proxy serves the old port and nothing listens on the new one. Further detail: DoT clients are served the old certificate on the old port until an unrelated restart; after expiry strict DoT clients fail. The Resolver page shows the new values. Unbound was reconfigured by pfSense on such changes. The PR body's "Known limits" lists `active_interface`, `enablessl` and custom options but not `sslcertref`, `tlsport`, `port`, which are read live at the proxy's last start and not snapshotted.

## M13. The issue's mode "pfB-DNS on, DNSBL off" is not delivered; the launcher never passes `--no-module`
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:18`, `:25-28`, `:687`, `:736`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4037-4061`, `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4049-4051`; spec `pfb-issues.md:16-27`, `:87`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:18`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:25-28`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:300-352`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:687`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:713`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:736`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:745`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:761`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027-4061`; `tests/dns_proxy/test_no_module.py` (317 lines); `tests/dns_proxy/test_privilege_drop.py:47,94,113,254-266`; `tests/dns_proxy/test_integration_unbound.py:383-445`; PR body; issue #3515
- What is wrong: issue #3515 (Modes table, Verification, amended owner decision of 2026-10-18: own "pfB-DNS" tab, toggle independent of DNSBL) asks for a mode where the proxy runs with no module and no DNSBL decision. The Python side implements `--no-module` with tests, but the rc command line always passes `--module-dir /var/unbound` and never `--no-module`. The PR body describes a checkbox on the DNSBL page and does not mention the flag. Further detail: the rc line always passes `--module-dir /var/unbound --user unbound` and never `--no-module`; the flag occurs in `src/` only inside `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py`. Issue #3515 (amended 2026-10-18) asks for a pfB-DNS tab, a toggle independent of DNSBL and the mode "pfB-DNS on, DNSBL off: no module"; the head ships a DNSBL-page checkbox and the PR body describes that older design and never mentions `--no-module`. Removal option: drop the option, the `ModuleType | None` type, the `assert module is not None`, the second forward/log/SERVFAIL block in `resolve()`, three guards in `serve()`, `test_no_module.py` and about 110 further test lines; or wire it from PHP.
- Scenario: proxy running while DNSBL is off (the rc comment says this state is kept after an abandoned restore: snapshot set, DNSBL disabled). Further detail: (a) a reader takes "Fixes #3515" at its word; (b) DNSBL is off while the Resolver snapshot is still set (`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4048-4051`: an abandoned restore keeps the proxy serving): the rc script starts the proxy, which boots `pfb_unbound.py` from `/var/unbound`.
- Consequence: the spec'd mode is absent. In that state the proxy boots `pfb_unbound.py` from whatever is left in `/var/unbound`: stale lists keep blocking with DNSBL "off", or, if the file is gone, the process exits and relaunches every 5 s with DNS down. About 320 test lines and a documented flag describe a mode that is not live. Further detail: (a) the issue's mode and two verification bullets are not delivered and closing the issue hides it; a mode with about 40 product lines and 430 test lines has no production entry point. (b) if the chroot teardown (`pfblockerng.sh:425-427`) removed the module files, the boot raises, the process exits with a traceback and is relaunched every 5 s with nothing serving the Resolver's port; if the files remain, the proxy runs a module the admin turned off.

## M14. While Unbound restarts, every forwarded query is answered SERVFAIL at once
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:604-629`, `:642-659`, `:349-351`, `:361-363`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:349-351`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:361-363`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:380-381`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:608-610`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:613-629`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:642-659`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:13538-13541`
- What is wrong: one UDP datagram is sent to Unbound and never resent. A closed port returns ICMP port-unreachable through `error_received`, TCP gets ECONNREFUSED; the proxy answers SERVFAIL immediately, with no retry and no wait up to `--timeout`. Further detail: a UDP forward that gets ICMP port-unreachable sets the exception in `_ReplyCatcher.error_received`, `_forward_udp` returns None at once and `resolve` answers SERVFAIL; on TCP a refused connect returns None. Nothing holds or retries.
- Scenario: any Unbound restart or reload while the proxy keeps running (pfSense restarts Unbound on many events; a DNSBL reload restarts Unbound and then the proxy, `src/usr/local/pkg/pfblockerng/pfblockerng.inc:13538-13541`). Further detail: pfSense restarts or reloads Unbound (config changes, DHCP registration, the apply's own Resolver restart, which restarts the proxy only afterwards).
- Consequence: a short restart that clients used to ride out by retransmitting into silence becomes an immediate SERVFAIL, which stub resolvers treat as final; one log line per query as well. Further detail: before the change a client got no answer and retried after its own timeout, usually succeeding; now it gets a failure within milliseconds, and stubs that treat SERVFAIL as final report a resolution failure. One warning line per query.

## M15. Without `--user` the proxy keeps root, silently
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:686`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:723`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:734-735`; docstring example `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:6-7`
- What is wrong: `--user` defaults to "keep it". The packet parser, the whole module and every import from `--module-dir` then run as root, unchrooted; inside Unbound the same module ran as `unbound` in a chroot.
- Scenario: any launch other than the generated rc script (manual start, a future caller, the docstring's own usage example, which has no `--user`).
- Consequence: a parser or module bug reachable from the LAN is root on the firewall; anything writable in `/var/unbound` becomes root code at the next start. The rc script passes `--user unbound`.

## M16. The proxy gives up after 5 s and answers SERVFAIL while Unbound is still resolving
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:349-351`, `:361-363`, `:613-629`, `:678`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:302`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:625-627`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:653-654`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:678`
- What is wrong: `--timeout` defaults to 5 s, also the common stub timeout. Unbound's own retry budget is far longer and it answers slow resolutions late. Further detail: Unbound can work on a name longer than `--timeout`. The proxy answers SERVFAIL at 5 s and closes the per-query socket (or the TCP connection); Unbound's late answer is discarded.
- Scenario: a cold-cache or slow-authoritative lookup that Unbound finishes after 6-10 s. Further detail: a slow recursion.
- Consequence: the client gets SERVFAIL at 5 s (and the module logs a servfail reply) where Unbound alone would have answered late or let the client retry into the finished answer. Further detail: a client whose own retry would have been answered from Unbound's cache receives SERVFAIL at about the moment it would retry; the module's `reply_servfail` callback logs it.

## M17. The shim's `qname_str` does not sanitise as Unbound's does
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:131-144` (`_label_text`); `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:168-176`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:2662-2673`, `:3248-3256`, `:3354-3372`, `:3647-3650`, `:6286-6293`, `:7399`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:4`, `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:168-181`; `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:131-144`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:97`; consumers `src/usr/local/pkg/pfblockerng/pfb_unbound.py:2662-2673`, `src/usr/local/pkg/pfblockerng/pfb_unbound.py:2792`, `src/usr/local/pkg/pfblockerng/pfb_unbound.py:7399`
- What is wrong: real pythonmod `qname_str` is `dname_str()`, which prints `?` for every byte outside `[A-Za-z0-9-_*]`. The shim passes every byte 0x21-0x7E literally (only `.` and `\` escaped as `\.` and `\\`) and writes the rest as `\DDD`. The module was written against the sanitised form: it splits and compares names on `.` and puts the name unescaped into CSV log lines and text RRs; `_log_text` escapes backslashes again. Further detail: pythonmod's `qname_str` is `dname_str()` output, which prints every octet that is not alphanumeric, `-`, `_` or `*` as `?`. The shim prints 0x21..0x7E raw, `\.` and `\\`, and other bytes as `\DDD`. "Behaviour mirrors Unbound 1.2x" and the `MAX_REPORT_QNAME` comment describe the shim, not Unbound. One report says Unbound's own presentation form escapes at least `;`, `(`, `)`.
- Scenario: a LAN client queries a name whose labels hold `,` `"` `<` `>` `'` `|` `;` `/`, a space, a control byte, or a literal dot inside one label (wire labels `[a.b][example][com]`, shim text `a\.b.example.com.`), under a blocked zone. Further detail: a client queries a name whose labels hold `,` `"` `<` `>` `;` `/` `'` `$`, a space, control bytes, or a dot inside a label. Probe: labels `a,b"<c>;x` and `ex.mple` give `'a,b"<c>;x.ex\\.mple.'`; Unbound would give `a?b??c??x.ex?mple.`.
- Consequence: attacker-chosen punctuation reaches `dnsbl.log`, `dns_reply.log`, `unified.log` and their readers (PHP reports, widgets, sqlite counters): shifted or forged fields, stored markup if a viewer does not escape, `\092032`-style double escapes. The module walks suffixes of a name that is not under them, so block and allow verdicts, regex rules, whitelist entries and the decision memo differ between proxy mode and Unbound-hosted mode. Further detail: the module lower-cases and splits this string on `.`: the single label `x.blocked` under `example` becomes `x\`, `blocked`, `example` and is matched as a subdomain of `blocked.example` (false block or false whitelist; TLD-allow reads the wrong label). Characters the module never saw inside Unbound reach `python_control` matching, the reply-text RRs (`"{} 300 IN A {}".format(qname_str, ...)`, parsed by `rr_from_text`/`shlex`), the CSV logs, sqlite and the PHP/GUI readers (possible field or markup forgery where a reader assumed the sanitised form; readers not checked).

## M18. An IPv4-mapped IPv6 peer becomes its IPv4 address as the client identity
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:163-176` (`_unmapped`), used at `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:530`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:578`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:7487`
- What is wrong: the unmapped address is what the module and Unbound's ACL see. The module trusts `127.0.0.1` for `python_control` (legacy option) and per-client bypass lists.
- Scenario: a host on an IPv6 listener sends from source `::ffff:127.0.0.1` or `::ffff:<bypassed client>`.
- Consequence: if the packet reaches the socket, the sender is treated as loopback or another client: control commands, policy bypass, another network's ACL. Rests on whether the pfSense kernel drops IPv4-mapped sources on the wire.

## M19. EDNS(0) padding is lost for DoT clients
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:515-555`, `:632-664`
- What is wrong: Unbound pads only when the query arrived on a TLS comm point (`msgparse.c:1029-1038`, `msgencode.c:960`). The proxy terminates TLS and forwards plain TCP plus PROXYv2, so Unbound never pads; the proxy's own answers never pad either. RFC 7830 section 4: a responder MUST pad when the query carried the Padding option.
- Scenario: a DoT client (Android Private DNS, stubby, systemd-resolved) sends queries with the Padding option.
- Consequence: response sizes on the encrypted channel are no longer padded to 468-byte blocks; the traffic-analysis protection clients had with the Resolver's own DoT goes away silently.

## M20. The module runs synchronously on the only thread; a blocking call stalls every client
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:321-325`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:2994`, `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3406`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:321-325`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:358`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:372`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:431`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:596`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:2942-2995`, `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3084-3091`, `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3163-3174`, `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3396-3408`, `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3470-3477`
- What is wrong: `module.operate()` and the callbacks run on the single event-loop thread. Inside Unbound a blocking call stalled one of N worker threads. The module has blocking paths (`time.sleep(0.25)` retry loops in the direct-log and DB paths). Further detail: `operate`, the reply callbacks, the upstream-report callback, `dnswire.parse` of replies and per-query endpoint creation run synchronously on the loop. The module has paths that sleep or wait: `_db_run` retries with `time.sleep(0.25)` and `PRAGMA busy_timeout=100000` when the DB worker is not running; `_log_entry_direct` sleeps 0.25 s x up to 4 when the log pipeline is down; operator regexes run on client-chosen names. Inside Unbound this stalled one worker thread of several.
- Scenario: log file or DB briefly locked. Further detail: log listener failed to start and `/var/log/pfblockerng` unwritable; a locked stats database; a name crafted for a slow regex; or simply a query rate above one Python core.
- Consequence: all DNS for the LAN pauses for the length of the block; UDP slots fill meanwhile. Further detail: all DNS on every transport, the TCP idle/handshake timers and the observer socket pause for the duration; worst case about 1 query/s. No capacity figure is stated in the change.

## M21. DoT ignores the TLS settings the Resolver honoured from Custom Options
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` (whole); `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:696-704`
- What is wrong: only `sslcertref` and `tlsport` are read; `tls-ciphers`, `tls-ciphersuites`, `tls-min-version` are ignored and Python `ssl` defaults apply.
- Scenario: an operator who restricted ciphers or protocol versions for compliance.
- Consequence: the restriction silently stops applying to DoT once the proxy is on.

## M22. A permanent start failure repeats every 5 s forever, reloading the lists each time
- Where: `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4061`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:765-771`, `:120-126`
- What is wrong: `daemon -r -R 5` relaunches without limit or backoff. A permanent failure (no address binds, unknown user, `init_standard()` false, import error) repeats, each time binding, loading the lists and writing its error or traceback.
- Scenario: module dir broken after an update; port 53 held by another process.
- Consequence: continuous CPU and memory churn plus endless log growth with LAN DNS down. The docstring names this cost for DoT only.

## M23. Shutdown runs the module's `deinit` with no time budget; the rc script sends KILL 5 s after TERM
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:130-135`, `:487-503`, `:759-762`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3948-4031`, `:968-972`, `:1018-1024`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4064-4099`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:130-135`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:756-762`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:963-972`, `src/usr/local/pkg/pfblockerng/pfb_unbound.py:1022-1026`, `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3948-4030`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4065-4100`
- What is wrong: `deinit` runs synchronously on the loop thread after `frontend.stop()`: up to five thread joins of 5 s each (worst case 25 s); on FreeBSD each watcher sits in `kqueue.control(None, 1, 2.0)` which the stop Event does not wake. The DB worker and log listener drain only after the watcher joins. While `deinit` blocks the loop runs no signal handler. The rc stop sends KILL 5 s after TERM. Further detail: rc stop sends TERM, then KILL at 5 s. `shutdown(module)` calls `deinit()` synchronously, which joins up to five threads with `join(timeout=5)` each. On FreeBSD each watcher waits in `kqueue.control(None, 1, 2.0)`, woken only by its timeout or a directory event, not by the stop Event; `frontend.stop()` unlinks `pfb_upstream.sock` in the watched directory just before, which puts all watchers into a fresh 2 s wait (about 4-6 s with two or three watchers, argued not measured).
- Scenario: stop or restart (every DNSBL reload restarts the proxy) while a module thread is busy or slow to wake. Further detail: an ordinary stop or restart (every full reload) with `python_control` on; or a watcher busy in a swap, or a DB/async worker with a backlog.
- Consequence: KILL lands mid-`deinit`: queued counters and log lines are lost, sqlite files closed uncleanly, stale observer socket and pidfiles left, "ignored TERM for 5 s" logged. Inside Unbound the same `deinit` had no such deadline. Further detail: the proxy is killed inside `deinit`: unflushed counters and queued log lines are lost, the observer socket file stays behind, and syslog says "ignored TERM for 5 s". Port 53 is already closed for the whole wait on every restart. A TERM during module boot kills the process outright (handlers are installed only after boot, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:754-757`). Inside Unbound the same `deinit` has no 5 s deadline. Tests assert exit 0 on SIGTERM only with idle watchers on Linux (see M182).

## M24. "The proxy exits only when no plain address binds" is not true
- Where: PR body "Shipped proxy"; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:38-39`, `:723`, `:735-736`, `:765-771`
- What is wrong: the proxy also exits on an unknown user or refused drop, on any module boot failure (uncaught), on a DoT temp-file `OSError`, and on a non-`OSError` from `bind()` (`--port 70000` gives `OverflowError`).
- Scenario: `/var/unbound/pfb_unbound.py` missing or failing to import at start.
- Consequence: relaunch loop every 5 s with every client-facing address down, while the text promises exit only for the no-address case.

## M25. One connection's queries are resolved strictly one at a time
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:537-546`
- What is wrong: `_tcp_client` reads one framed query, awaits `resolve`, writes, then reads the next.
- Scenario: a DoT or TCP client that pipelines (stub resolvers with a persistent DoT connection) sends A, B, C; A takes 5 s to fail (10 s with M26).
- Consequence: B and C are not read until A is done. Unbound answers pipelined TCP queries as each completes.

## M26. A timeout on a reused upstream TCP connection is retried, not only an idle close
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:642-659` (comment at `:657`), docstring `:15`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:642-659`
- What is wrong: `reused` is true for any existing writer and the `except (OSError, IncompleteReadError, TimeoutError)` retries on a fresh connection for every failure. The comment says "a connection Unbound closed while idle gets one fresh try, nothing else does". `_forward_udp` never retries. Further detail: the comment says "a connection Unbound closed while idle gets one fresh try, nothing else does". The `except` covers `TimeoutError`, `OSError` and `IncompleteReadError`, and the retry condition is only `reused` (true for any second query on a connection).
- Scenario: second or later query on one client TCP/DoT connection; Unbound takes longer than `--timeout`. Further detail: a TCP or DoT client asks a fast name, then on the same connection a name Unbound takes longer than 5 s to resolve.
- Consequence: the query is sent to Unbound twice; the client waits 10 s or more instead of 5 s for its SERVFAIL; the connection's other queries wait behind it; every persistent TCP client doubles upstream load during a stall. `tests/dns_proxy/test_hostile.py:279` pins only the closed-while-idle case. Further detail: the connection is closed, the same query is sent again on a new one and waited for again: the client waits 2 x timeout (10 s) for one SERVFAIL, Unbound gets the query twice (two log lines, two observer reports), later queries on the connection queue behind it. The first query on a connection and every UDP query wait once. `tests/dns_proxy/test_hostile.py:279-303` covers only the closed-while-idle case.

## M27. The listen addresses are a list fixed at apply time, without link-local addresses
- Where: `src/usr/local/pkg/pfblockerng/pfblockerng.inc:3978-4012`, `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4037-4039` (PHP, outside the Python scope); `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:230-239`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:725`
- What is wrong: a new address on an interface (new DHCP lease, new prefix delegation, a VIP added, an interface or VPN enabled) reaches the proxy only at the next pfBlockerNG apply; `fe80::` addresses are excluded. The code comment calls the first half a shortcut.
- Scenario: the Resolver was on "All" (Unbound's wildcard socket answered on any address, including later ones and link-local); an address appears after the last apply, or clients use the firewall's link-local address as DNS server.
- Consequence: those clients get no answer until the next apply or cron run.

## M28. The write to Unbound over TCP (`drain()`) has no timeout
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:647-652`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:651-652`
- What is wrong: connect and reads are under `wait_for`; `await self._writer.drain()` is not, and `resolve()` has no overall deadline. The client's idle timeout does not run while `resolve()` is awaited. Further detail: the client side has a bounded drain (`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:546`); the upstream side does not.
- Scenario: Unbound stops reading (stopped, hung, full buffers) while a client sends queries near 64 KiB over TCP. Further detail: Unbound stops reading its TCP socket; a query frame plus the PROXYv2 header exceeds the 64 KiB high-water mark (or the kernel send buffer is full).
- Consequence: the client handler waits without limit and holds one of 128 slots; enough of them and new TCP/DoT clients are turned away. Further detail: the handler waits without bound and holds one of the 128 TCP slots, since no idle timeout applies during `resolve()`.

## M29. `--timeout` bounds each await on the TCP hop, not the query; TCP replies are not matched to the query id
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:647-654` vs `:625`, `:605`, `:15`, `:384-404`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:15`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:384-404`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:613-629`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:646-654`
- What is wrong: UDP uses one `wait_for` for the whole exchange. TCP applies `timeout` to connect, to the 2-byte length and to the body separately. TCP replies are not matched to the query id; UDP replies are. Further detail: the option text "wait for Unbound before answering SERVFAIL (default 5)" reads as a bound per query. UDP bounds the whole exchange once; TCP applies it separately to connect, to the 2-byte length and to the body (15 s per attempt, 30 s with M26); a SafeSearch name adds a second full `forward` for the chase; `drain()` has none (M28).
- Scenario: Unbound accepts and trickles; a slow resolution on a persistent TCP/DoT connection (first attempt 5+5, retry 5+5+5); a SafeSearch chase doubles it. Further detail: Unbound accepts but trickles, or is slow on both the name and the chase target.
- Consequence: a TCP/DoT query can take up to 3x `--timeout` per attempt, 25 s with the retry and 50 s with a chase, holding the client slot; the documented "wait for Unbound before answering SERVFAIL (default 5)" holds only for UDP. Further detail: a TCP/DoT client can wait 15-30 s or more holding one of the 128 slots where the option says 5.

## M30. Each forwarded reply (up to 64 KiB) is parsed and regrouped synchronously on the one loop
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:365`, `:369`, `:401`; `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:264-293`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:196-227`
- What is wrong: client queries are capped at 8 records so "a hostile packet costs a constant", but the reply to a forwarded query (up to about 5,900 records by the `*11` check) is parsed, grouped into rrsets and handed to the module on the event loop. The caps count queries and connections, not cost.
- Scenario: a client repeatedly queries, over TCP, a name it controls whose answer is a 64 KiB rrset that Unbound serves from cache.
- Consequence: the single thread is saturated by parsing; every client's latency rises, then the UDP cap fills. `--no-module` is not affected.

## M31. "DoT off" has no operator-visible form; the service shows as running
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:696-704`, `:732-733`, `:750-751`; UI promise at `UI:2883`; status at `pfblockerng.xml:52`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:12483`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:696-704`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:732-733`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:230-239`
- What is wrong: with `--dot` and a certificate that is missing, unusable or passphrase-protected, or a DoT port that binds nowhere, the proxy logs one line and serves plain DNS only. The move deletes `unbound/enablessl`. Nothing else reports the condition. Further detail: an unusable certificate, an encrypted key, or a DoT port that binds nowhere turns DoT off; failure does not deny. Deliberate per the docstring.
- Scenario: Resolver has SSL/TLS Service on, operator ticks DNS Proxy, certificate cannot be loaded or port 853 is taken. Ran `--dot --pfsense-config /nonexistent`: exit 0, one `error:` line, plain listener up. Further detail: the admin enabled DoT; the certificate is later deleted or replaced by one with a passphrase.
- Consequence: DoT clients lose service; the Services page shows running, the DNSBL page shows the option on, no notice is filed. Further detail: opportunistic DoT clients fall back to clear text with no notice in the GUI; the admin believes DNS is encrypted.

## M32. A DoT set-up failure at start is held for the life of the process
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:696-704`, `:732-733`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:696-704`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:62-70`
- What is wrong: `(None, None)` is "DoT off" forever, with one error line; a DoT port busy at start is skipped the same way. The cause can go away and the proxy never learns. Further detail: the stated ground is "a supervisor restart would not fix it"; transient causes are treated the same as permanent ones.
- Scenario: the proxy boots while the referenced certificate is missing or its key unusable, then the admin fixes it; or the DoT port is still held by the Unbound being moved off it. Further detail: the proxy starts while `config.xml` is unreadable or half written, or the certificate is replaced a moment later.
- Consequence: DoT stays off although the configuration says on; fixed only by a restart nothing triggers. Further detail: DoT clients are refused until the next manual or apply-driven restart; one error line; the service shows as running.

## M33. An upstream SERVFAIL is logged and counted twice
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:368-372`, `:406-413`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3480-3525`, `:3877-3888`, `:7691-7695`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:365-373`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:406-413`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3496-3521`, `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3877-3888`, `src/usr/local/pkg/pfblockerng/pfb_unbound.py:7691-7695`
- What is wrong: for a SERVFAIL (or REFUSED) from Unbound the proxy gives MODDONE a non-None `return_msg` built from the error reply with `return_rcode = 2`. The module logs a `reply` row with the client address and enqueues `("resolver",)`; `_send` then fires `reply_servfail`, which logs a `servfail` row and counts again. Inside Unbound `return_msg` is NULL there, the MODDONE line is attributed to the resolver (127.0.0.1, not counted), so the count is 1. Further detail: the proxy stores Unbound's error reply as a non-None `return_msg` with `return_rcode = 2` and runs MODDONE; the module takes the `qstate.return_msg` branch, `get_details_reply("reply", ...)` with the client address: one `dns_reply.log` row and one `("resolver",)` counter increment. `_send` then fires `reply_servfail`, which logs and counts again. Inside Unbound the iterator leaves `return_msg` NULL on SERVFAIL, so MODDONE logs against 127.0.0.1/`resolver` and does not count. The proxy's own SERVFAIL paths skip MODDONE and count once.
- Scenario: any client query Unbound answers SERVFAIL (validation failure, unreachable upstream). Further detail: any query for which Unbound returns SERVFAIL (upstream down, DNSSEC bogus, unreachable authoritative).
- Consequence: `totalqueries` in `pfb_py_resolver.sqlite` rises by 2 per SERVFAIL; `dns_reply.log` gets two client-attributed rows. Further detail: probe output for one query: rows `...,reply,A,A,0,allowed.example,192.0.2.10,ServFail,unk` and `...,servfail,...`; counter tasks `[('resolver',), ('resolver',)]`. The Resolver total-queries counter (denominator of the dashboard block percentage) and the reply log double for every upstream failure. No test asserts the row count for a relayed SERVFAIL.

## M34. The reply log loses the `cache` and `local` kinds; every relayed answer is `reply`
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:7-10`, `:103-107`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:358-374`, `:406-413`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3501-3503`, `:3639-3645`, `:3835-3875`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:358-372`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:411-413`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:7-10`, `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:103-107`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3480-3521`, `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3637-3648`, `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3835-3888`, `src/usr/local/pkg/pfblockerng/pfb_unbound.py:7691-7693`
- What is wrong: `reply_cache` and `reply_local` are registered but never fired. Every forwarded query is shown to the module as a fresh resolution (NEW then MODDONE) and logged as `reply`, including answers Unbound served from cache or local data. The PR body's "Known limits" says nothing about reply logging. Further detail: all five callback kinds are registered; only `reply`, `reply_servfail` and `query_response` are ever fired. Every forwarded query runs MODDONE, which logs type `reply`. Inside Unbound a cache hit skips the module chain and fires only `inplace_cb_reply_cache`.
- Scenario: DNS Reply logging on; a client asks `example.com` twice, or a host override. Further detail: any repeated query, any host override or local-zone name, with DNS Reply logging on.
- Consequence: `dns_reply.log` never shows `cache` or `local`; the type column and TTL handling for cache hits change (remaining TTL, first answer rrset's type); reports and statistics that split by kind change meaning when the toggle is flipped. Further detail: `dns_reply.log` and the DNS Reply report show every answer as `reply`; the TTL column holds Unbound's remaining TTL as if fresh; reports that split cache/non-cache show zero cache hits. The DNSBL matcher and reply logger now run on every query (more log volume and Python work on the single loop; a cached answer is now filtered). Unbound's own counters no longer see blocked queries, so `unbound-control stats` under-counts. Not stated in the PR text.

## M35. `return_rcode` from the first lookup survives the SafeSearch chase
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:368-376`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:393-404`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:7295-7297`, `src/usr/local/pkg/pfblockerng/pfb_unbound.py:7343-7383`, `src/usr/local/pkg/pfblockerng/pfb_unbound.py:7690-7698`
- What is wrong: the first upstream reply sets `qstate.return_rcode` to its error rcode. The module plants the CNAME and asks restart without resetting it; `_chase_cname` replaces `return_msg` and leaves `return_rcode`. The module resets it only when the chase found an address or a baked address exists.
- Scenario: a SafeSearch CNAME entry with no baked address, Unbound answers the original name SERVFAIL/REFUSED, the chase finds no address of the asked type.
- Consequence: `_send` sees rcode != 0 and sends a bare SERVFAIL/REFUSED where Unbound's restarted iterator would give NOERROR + lone CNAME (the result `tests/dns_proxy/test_safesearch.py:218-224` pins after a first lookup that succeeded). The test covers only rcode 0.

## M36. Type names outside a 21-entry table read `TYPE<n>` where Unbound prints the mnemonic
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:35-57`, `:85-86`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:183-185`, `:219`; `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:35-57`, `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:85-86`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:183-189`, `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:219`
- What is wrong: `_TYPE_NAMES` has 21 entries; Unbound's sldns table names all assigned types (CAA, NAPTR, TLSA, SSHFP, HINFO, SPF, LOC, URI, AXFR/IXFR). `qclass_str` also gives `CLASS3` for CH where Unbound gives `CH` (not read by the module today). Further detail: `qtype_str`, `rk.type_str` and `qclass_str` come from `_TYPE_NAMES`; anything else is `TYPE<n>` / `CLASS<n>`. pythonmod uses `sldns_wire2str_type` / `sldns_wire2str_class`.
- Scenario: a client queries CAA or any type not in the table. Further detail: a query or answer of type NAPTR, CAA, TLSA, HINFO, SSHFP, SPF, URI, LOC, CDS, ZONEMD, or class CH (`version.bind`). Probe: `TYPE35`, `TYPE257`, `CLASS3`.
- Consequence: the module's reply and block logs show `TYPE257` where the same install showed `CAA`; anything keyed on the type text sees a different value in proxy mode. `tests/dns_proxy/test_unbound_shim.py:200` asserts `TYPE65280` only, so the gap is untested. Further detail: the type columns of `dns_reply.log` and `dnsbl.log` read `TYPE257` in proxy mode and `CAA` under Unbound; reports, filters and per-type statistics keyed on the text split. The names the module branches on (`A`, `AAAA`, `CNAME`, `PTR`, `SOA`, `NS`, `NSEC3`, `DNSKEY`, `DS`) are in the table.

## M37. Non-QUERY opcodes: silence from Unbound is a silent drop, not a logged SERVFAIL
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:337-338`; docstring `:15`, `:26-27`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:334-338`; docstring `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:15`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:26-28`
- What is wrong: for opcode != 0 the proxy returns `await forward(wire)` directly. `None` (timeout, no descriptor) means no reply and no log line, in both modes. Every other forwarding path turns `None` into a logged SERVFAIL; the docstring says "silence is a SERVFAIL". Further detail: the opcode path returns `await forward(wire)` raw; both sibling paths (`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:348-351`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:361-363`) turn None into SERVFAIL plus a warning. "silence is a SERVFAIL, as in the module mode" and the `--timeout` text hold only for opcode 0.
- Scenario: a NOTIFY, UPDATE or STATUS packet while Unbound is down, slow, restarting or out of descriptors. Further detail: NOTIFY/UPDATE/STATUS while Unbound is down, silent or restarting.
- Consequence: UDP client gets nothing; TCP/DoT client gets no frame and waits; nothing is logged. `tests/dns_proxy/test_frontend_e2e.py:192` covers the answering case only. Further detail: the UDP client gets nothing; over TCP the connection stays open with no frame; the log shows nothing. `tests/dns_proxy/test_frontend_e2e.py:192` tests only the answered case. Also: "every other query is forwarded to Unbound" / PR body "Everything else goes to Unbound" exclude QDCOUNT != 1, more than 8 extra records and unparseable questions, which the proxy answers FORMERR itself.

## M38. SIGTERM/SIGINT handlers are installed only after bind, drop, boot and listeners
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:736`, `:754-757`
- What is wrong: the handlers are added after `boot()`, `serve_listeners` and `serve_observer`.
- Scenario: TERM during boot (a restart requested right after a start; boot is the long step).
- Consequence: default action: the process dies with no `shutdown(module)`, although `init_standard` may already have started threads and opened sqlite. A SIGINT in that window is a traceback.

## M39. A proxy-built reply over 65535 bytes raises `struct.error` in the TCP handler
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:543-548`; `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:332`
- What is wrong: `struct.pack("!H", len(reply))` raises `struct.error`, which is not an `OSError`; only `OSError` is caught. Same for one RR's rdata over 65535 in `encode`. Rdata names are written uncompressed, so the re-encoded output is larger than Unbound's input.
- Scenario: SafeSearch chase over TCP: planted CNAME plus every answer RR of an upstream reply already near 64 KiB.
- Consequence: the TCP/DoT client loses its connection without a reply; an unhandled-exception traceback goes to the log (one report: to the logging root / `py_error.log`, not `dns_proxy.log`). The `finally` still frees the slot.

## M40. The SafeSearch chase ignores the reply's TC bit and rcode; a failed chase yields the baked address
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:384-404`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:7340-7363`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:384-404`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:7286-7374`
- What is wrong: `_chase_cname` reads only `.answers` of Unbound's reply. A silent Unbound, a SERVFAIL/REFUSED reply and a truncated reply are all "the target has no records"; the reply's id, rcode, TC bit and question are never looked at. The final answer takes flags from the planted message. A reply that fails to parse is a SERVFAIL while silence is the baked address. Further detail: `_chase_cname` keeps only the answer records of the chase reply. `wire is None` gives `answers = []` with no log line; the rcode, TC bit and authority section are never looked at; the chase goes over UDP with the proxy's own OPT (1232) and a TC reply is not retried over TCP.
- Scenario: SafeSearch CNAME redirect over UDP; Unbound answers the chase with TC set (large or signed answer; without client EDNS the limit is 512), or with SERVFAIL, or not at all. Further detail: (a) Unbound is silent or down for the chase, or answers SERVFAIL/REFUSED/NXDOMAIN; (b) the target's answer does not fit and comes back truncated with no answers.
- Consequence: the client gets the baked, possibly stale address (after the full timeout when silent), or a partial answer with TC clear so it never retries over TCP, presented as a normal answer; "resolved to nothing" and "could not ask" are indistinguishable. No test drives the chase with a silent or failing upstream. Further detail: the client gets the module's baked address, or with no baked address NOERROR with a lone CNAME, where the iterator's combined answer carried the target's NXDOMAIN/SERVFAIL or the real address. No "no reply from Unbound" warning is written on this path. Tests treat an empty chase as the designed case; none covers a silent or failing Unbound.

## M41. Non-QUERY opcodes are forwarded unparsed, before the one-question and `MAX_QUERY_RRS` checks
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:337-338`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:331`
- What is wrong: the packet and its reply are relayed unparsed, with any counts; the "hostile packet costs a constant" claim does not cover this path.
- Scenario: NOTIFY/UPDATE/garbage with any counts.
- Consequence: the cost is Unbound's; the packet is never parsed, logged or shown to the module.

## M42. Replies the proxy builds itself are not fitted to the client's UDP size and never set TC
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:245-260`, `:384-404`, `:545`, `:575-584`; `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:123`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:256-260`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:399-402`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:545`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:584`; `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:299-334`
- What is wrong: `_answer` and `_error` never truncate or set TC. `_edns_for` always advertises 1232 and the chase query advertises 1232 whatever the client advertised; the result is re-encoded with rdata names expanded and one CNAME prepended. Over TCP a reply above 65,535 bytes makes `struct.pack("!H", ...)` raise. Further detail: `_answer()` output (planted CNAME plus every chased record; block answers) is never checked against 512 octets (no EDNS) or the client's advertised size and TC is never set (RFC 1035 4.2.1, RFC 6891 6.2.3/6.2.5). The chase advertises 1232 whatever the client advertised; with no OPT the chase answer may be up to 512 and the CNAME is added on top.
- Scenario: SafeSearch CNAME redirect over UDP when the target's answer is large (many A/AAAA, RRSIGs with DO), or the client sent no OPT or a small payload size; source address may be spoofed. Further detail: a UDP client without EDNS asks a SafeSearch-redirected or CNAME-validated name whose target has a large address set (about 30 A records).
- Consequence: a UDP reply larger than the client accepts (dropped, rejected or fragmented), where Unbound truncates and sets TC; about 1.2 KiB for a 30-byte query toward a spoofed address; over TCP the handler dies and the connection closes without an answer. Further detail: an oversized datagram that a conforming stub may reject or that is fragmented or dropped; no TC, so no TCP retry. Relayed replies are unaffected.

## M43. `--module-dir` is first on `sys.path` for the life of the process, and root is kept unless `--user` is given
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:448-456`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:19`, `:686`, `:734-736`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:448`
- What is wrong: `install()` puts `/var/unbound` at `sys.path[0]` until shutdown; every later import (lazy standard-library imports included) is looked up there first. `--user` defaults to keeping root. Further detail: every later import (lazy stdlib imports, the module's own imports) resolves in `/var/unbound` first.
- Scenario: the proxy is started without `--user` (by hand, a future caller, a test harness). Whoever controls the `unbound` account drops `pfb_unbound.py`, `pfb_dnsbl_regex_rules.py` or a file named after a late-imported standard-library module. Further detail: a file named like a stdlib or third-party module appears in `/var/unbound` (feed download, Unbound writing there, an operator's file).
- Consequence: code of the `unbound` account runs as root. Further detail: that file is executed in the proxy with the proxy's privileges (root in the M15 case), outside a chroot.

## M44. A chase that gets no reply from Unbound logs nothing
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:400-401`
- What is wrong: `_chase_cname` treats `forward` returning `None` as "no answers" silently; the two sibling call sites log `no reply from Unbound for ...`.
- Scenario: SafeSearch CNAME entry (duckduckgo, pixabay); Unbound does not answer the chase query.
- Consequence: the client silently gets the baked address or a lone CNAME; the operator has no trace that Unbound was unreachable for the target.

## M45. Supplementary groups are cleared (`setgroups([])`), not "set to NAME's"
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:149-157`; docstring `:21-22`, `:150-151`; `tests/dns_proxy/test_privilege_drop.py:249`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:21-23`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:149-157`; `tests/dns_proxy/test_privilege_drop.py:249,265`
- What is wrong: the docstring says "supplementary groups, group and user are set to NAME's" and that root-to-root "changes nothing". The code calls `os.setgroups([])` and never `os.initgroups`. Unbound does `initgroups()` for its `username`. The test asserts `"Groups": []`, pinning the code, not the claim. Further detail: docstring: "supplementary groups, group and user are set to NAME's". Code: `os.setgroups([])` (`os.initgroups` would do what the sentence says; Unbound itself calls `initgroups()` for its `username`, from memory). The test pins `"Groups": []`.
- Scenario: the `unbound` account has a supplementary group that grants access to a log, list, GeoIP database, feed file or socket. Further detail: `--user unbound` where a log or data directory is reachable only through a supplementary group.
- Consequence: Unbound hosting the module has that access; the proxy hosting the same module does not, and the file access (or the boot) fails only in proxy mode. Further detail: the module can write a file when hosted by Unbound and gets `EACCES` when hosted by the proxy; the documentation says the opposite. On a stock pfSense the account has only its primary group. Second branch: started as non-root with `--user <self>`, `setgroups` fails EPERM and the proxy exits 1, although the docstring says becoming the user the process already is "works".

## M46. The chase query carries RD only; the client's CD bit is not copied
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:399`; `tests/dns_proxy/test_safesearch.py:144-153`
- What is wrong: the chase differs from the first forward, which is the client's own bytes; the chase reply's rcode is discarded.
- Scenario: client sends CD=1 for a SafeSearch CNAME name whose target fails validation.
- Consequence: the client that asked for checking disabled gets the baked address instead of the unvalidated answer. The test pins RD-only, so this may be intended.

## M47. Queries are lost while the module boots; the docstring says none is
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:207-208`, `:213`, `:729-744`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:207-208`
- What is wrong: listeners are bound before `boot()` and served only after it. Datagrams wait only up to the socket receive buffer (FreeBSD default about 42 KiB, from memory) and TCP has `backlog=100`; boot loads every DNSBL list. The docstring claims "none is lost while the module boots". Further detail: "UDP datagrams wait in the socket until serve_listeners() reads them, so none is lost while the module boots." Only up to the receive buffer (and 100 for the TCP backlog).
- Scenario: any start or restart with large lists on a busy LAN. Further detail: a large feed set, a boot of many seconds, a busy LAN.
- Consequence: port 53 is open but silent for the whole boot; queries beyond the buffers are dropped; those that fit are answered seconds late in one burst (up to 512 forwarded at once) after clients gave up. Clients see timeouts, not refusals, so they do not fail over quickly. Further detail: queries beyond the buffer are dropped during every restart; the sentence says none.

## M48. The observer drops every `OSError` from `sendto` silently, for ever
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:60-63`, `:91-94`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:19`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:32-35`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:433-456`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:747-749`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:91-98`
- What is wrong: the swallow covers the transient cases the comment names and permanent ones: `EACCES`, `ENOENT`, `ECONNREFUSED`, `EBADF` after `deinit()`. It never warns once, unlike the `except Exception` branch. Further detail: the socket is 0600 and owned by whoever the proxy runs as; the comment says "only its owner (the user Unbound runs as) can report". The observer's `except OSError: pass` treats `EACCES`, `ENOENT`, `ECONNREFUSED`, `EMSGSIZE` all as "the proxy is not listening"; the `except Exception` branch warns once, the `OSError` branch never. The proxy cannot know either.
- Scenario: the proxy runs as a user other than Unbound's, could not create its socket, or the two working directories differ. Further detail: the proxy started without `--user unbound` (the documented default and the docstring's own example) with Resolver forwarding; or Unbound running as another user; or the proxy running `--no-module` while Unbound still loads the observer.
- Consequence: upstream-block detection is silently dead; no log on either side says so. Further detail: upstream-block logging and the Upstream counter stay at zero with no message anywhere; the PR claim "Upstream-block logging therefore keeps working" depends on a flag the docstring calls optional. Tests run both ends as one user. The shipped rc line passes `--user unbound`.

## M49. The "one log line per burst" flags re-arm only when the count reaches zero
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:48-49`, `:505-513`, `:552-554`, `:567-571`, `:586-588`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:48-49`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:505-513`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:552-554`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:567-571`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:586-588`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:427-429`; `tests/dns_proxy/test_connection_limits.py:5`, `:221-242`
- What is wrong: `tcp_overloaded` clears only when `_clients` is empty; `udp_overloaded` only when `udp_inflight == 0`. Further detail: `tcp_overloaded` is cleared only when `_clients` is empty and `udp_overloaded` only when `udp_inflight == 0`, not when the count falls below the cap. The docstring says "one log line per burst" / "per flood". No drop counter exists; there is no line saying the overload ended. (The malformed-report warning is once per process.)
- Scenario: a busy resolver that always has at least one TCP/DoT client connected (persistent DoT clients) or one UDP query in flight; overload happens, ends, and happens again later. Further detail: a resolver with always at least one TCP/DoT client connected (phones with Private DNS) or continuous UDP hits the cap, drains to normal load but not to zero, and hits it again later.
- Consequence: only the first overload is ever logged, possibly for the life of the process; later drops and refused connections are silent and no count exists. Conversely a client cycling 129 connections then closing all gets one line per cycle. `tests/dns_proxy/test_connection_limits.py:221` tests the re-log only after a full drain. Further detail: one warning ever; the second and later overloads drop queries or connections with no log line. The test re-arms only through a full drain.

## M50. A report larger than the platform's Unix datagram limit is dropped silently
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:89-95`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:95-97`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:95-97`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:445-452`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:84-94`; `tests/dns_proxy/test_upstream_observer.py:279-290`
- What is wrong: the report is one Unix datagram, hex-encoded (doubling it). Its limit is `net.local.dgram.maxdgram` (2048 on older FreeBSD, 8192 on newer, from memory), not the proxy's 8 options x 8192 hex digits + 1024 name (about 66 KiB). `EMSGSIZE` is an `OSError`, swallowed by the same `except OSError: pass` that means "proxy not listening". Further detail: the proxy accepts 8 options x 8192 hex digits plus a 1024-char name (about 66 KiB of JSON; the JSON doubles option bytes as hex and a qname is up to 4 chars per byte), but one report is one AF_UNIX datagram. FreeBSD `net.local.dgram.maxdgram` is 2048 (8192 on newer releases) and `recvspace` 4096/16384 (from memory). Nothing sizes the socket buffer. Tests at the cap call `relay_upstream_response` directly, never the socket, and run on Linux.
- Scenario: an upstream reply with a long EDE EXTRA-TEXT or other large options (padding, NSID, cookies) next to the EDE, while the Resolver forwards (for example over TLS). Further detail: an upstream reply with large EDNS options (padding from a DoT forwarder, long EDE text, NSID) plus a long name, exceeding about 2 KiB of JSON.
- Consequence: that upstream block is never logged or counted, with no warning anywhere. Further detail: `sendto` fails with `EMSGSIZE`, swallowed; that upstream block is never logged or counted and nothing says why. (Several sources also state the burst loss of M54 and the reject-whole of M55.)

## M51. Only the first malformed observer report in the life of the process is logged
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:319`, `:424-431`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:364-367`
- What is wrong: `_malformed_reported` is set once and never cleared. In the other direction, a module callback that raises on reports is logged once per report with no limit.
- Scenario: one malformed datagram early; weeks later the observer and proxy disagree on the report format (package upgraded, one side not restarted).
- Consequence: total loss of upstream-block logging and the Upstream counter produces no log line; "all reports rejected" looks like "no upstream blocks".

## M52. The daemon gives no readiness signal; the PHP side takes "pid file exists" as started
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:728-736`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4115-4124`, `src/usr/local/pkg/pfblockerng/pfblockerng.inc:13538-13542`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:204-209`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:723-744`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:765-771`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4061`, `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4115-4125`, `src/usr/local/pkg/pfblockerng/pfblockerng.inc:12226-12228`, `src/usr/local/pkg/pfblockerng/pfblockerng.inc:13078-13089`, `src/usr/local/pkg/pfblockerng/pfblockerng.inc:13262-13273`, `src/usr/local/pkg/pfblockerng/pfblockerng.inc:13538-13550`
- What is wrong: the pid file appears when the wrapper starts, before bind, privilege drop and module boot; `pfb_dns_proxy_await_running()` polls `isvalidpid` only. Further detail: sockets are bound, then the module boots (list loading, possibly many seconds), then listeners are served. PHP's `pfb_dns_proxy_await_running()` waits for the pidfile that `daemon -p` writes when the child is spawned, not when the proxy serves; the proxy has no ready signal PHP reads (`on_ready` is test-only).
- Scenario: apply or reload restarts the proxy; the port is still held, or the module boot fails. Further detail: any apply that takes the restart path; or a proxy that cannot boot (`init_standard()` False, module dir missing, port 53 held).
- Consequence: the apply log says "Restarting the DNS proxy ... completed" while the proxy is in a 5 s exit-and-restart loop and serves nothing. Further detail: the apply log says "completed", the ledger closes as converged and the widget reports the module wired while the proxy is still building lists or is in a crash/relaunch loop; service status flips between running and stopped. Clients queue in the bound sockets, get no answers for stop plus boot, then a burst of answers to queries already abandoned (which can trip the in-flight cap warning). With Unbound as host, `unbound-control status` succeeded only after `init_standard()` returned.

## M53. Every log line is a synchronous flushed write to the stderr pipe on the event-loop thread
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:78-80`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:350`, `:362`, `:570`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:78-80`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:362`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:378`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:465-468`
- What is wrong: `shim._log` writes and flushes on the loop thread; "no reply from Unbound" is one line per failed query. Further detail: no protection around the log write.
- Scenario: Unbound down under load, or the `daemon` supervisor slow, stopped or dead. Further detail: the `daemon(8)` supervisor is gone (killed alone) or stalled (blocked writing a full disk).
- Consequence: a full pipe blocks the whole event loop, so all DNS stalls; a dead reader raises `BrokenPipeError` out of the handlers. Further detail: gone: `BrokenPipeError` from `log_warn` inside `resolve()`'s `try` is caught, then `log_err` raises again from the handler, the query gets no reply and `_task_done` raises too. Stalled: the whole loop blocks in a log write and all DNS stops.

## M54. Upstream-block reports are dropped silently when the proxy's receive buffer is full or the proxy is restarting
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:91-94`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:420-431`, `:591-596`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:80-94`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:450-452`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:591-596`
- What is wrong: reports queue in the Unix socket's receive buffer (a few KiB to 16 KiB on FreeBSD, from memory) while the single event loop is busy; the sender is non-blocking and drops on a full buffer, a missing socket or an oversize datagram. Further detail: the observer sends one datagram for every upstream response (blocks or not) with a non-blocking `sendto` into a small kernel queue (Linux `net.unix.max_dgram_qlen` 10; FreeBSD `recvspace` a few KiB, from memory) and swallows `OSError`. The receiver is the proxy's single event loop.
- Scenario: a burst of upstream responses while the loop is in a long `operate()` or parsing, or any apply, which restarts the proxy for seconds while Unbound keeps resolving. Further detail: the loop is busy (module boot before `serve_observer` exists, a blocking module call per M20, `deinit`), or a burst of uncached queries.
- Consequence: the Upstream counter and `dnsbl.log` under-count upstream blocks with no trace. In Unbound-hosted mode the callback is in-process and cannot drop; the counter is presented as equal. Further detail: upstream blocks (issue #267 rows, the Upstream counter) go missing under exactly the load where they matter; nothing records the loss. Inside Unbound the callback was synchronous and lost nothing.

## M55. Observer and proxy disagree on report limits; one large option makes the whole report "malformed"
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:95-97`, `:275-287`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:84-92`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:95-96`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:277`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:285`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:424-430`
- What is wrong: the observer sends every EDNS option at any length. The proxy rejects a report with more than 8 options or an option over 8192 hex digits. The comment on `MAX_REPORT_OPTION_HEX` says 4 KiB is "more than an upstream UDP reply holds", but upstream replies also arrive over TCP and DoT, up to 64 KiB. Further detail: more than 8 EDNS options, or one option over 4 KiB, rejects the whole report instead of truncating; the in-Unbound module has no such cap. The comment justifies 4 KiB as "more than an upstream UDP reply holds", but the observer fires on every upstream response: with DoT forwarding or a TC retry the response arrives over TCP and an option may be up to 65535 bytes. The rejection uses up the one-time "malformed upstream report" warning.
- Scenario: an upstream reply with more than 8 EDNS options, or one option over 4 KiB (padding, a long EDE text set). Further detail: an upstream reply with cookie + NSID + padding + several EDEs + others; or an upstream TCP/DoT reply with one option over 4096 bytes.
- Consequence: that upstream block is not logged, and the first such report burns the single "malformed" warning, hiding later real corruption. Further detail: the block (EDE 15/17, or NXRA which needs no option) is not logged; the single warning blames the observer; later really malformed reports are silent.

## M56. Self-built replies never check the query's EDNS version and drop all options
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:245-253`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:245-260`
- What is wrong: the reply OPT is always version 0, size 1232. RFC 6891 section 6.1.3 requires BADVERS for version > 0; Unbound sends it. Further detail: `_edns_for` answers any client OPT with a version-0 OPT of size 1232 (DO copied); RFC 6891 6.1.3 requires BADVERS for an unimplemented version. Client options (cookie, NSID, padding on DoT) are dropped on built replies.
- Scenario: a query with EDNS version 1 for a blocked name; a client sending a COOKIE option. Further detail: a query with EDNS version 1 for a DNSBL-listed name.
- Consequence: the proxy answers NOERROR with the block address and an OPT claiming version 0, while the same query for an unblocked name gets BADVERS from Unbound. Further detail: a block answer with NOERROR where Unbound, which checks the version before any module runs (from memory), answers BADVERS. Forwarded queries are unaffected.

## M57. "Only its owner (the user Unbound runs as) can report" holds only when `--user` matches Unbound's user
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:19`, `:434-435`, `:447-448`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:93-94`
- What is wrong: the socket's owner is whoever the proxy runs as. Without `--user` (the default: keep) that is root, mode 0600, and Unbound (`unbound`) gets `EACCES` on every `sendto`, swallowed silently.
- Scenario: proxy started without `--user`, or with a different user than Unbound's (the rc script passes `--user unbound`).
- Consequence: upstream-block logging is off with no log line on either side.

## M58. A truncated UDP reply from Unbound is handed to the module as the answer
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:365-374`
- What is wrong: Unbound sets TC on a large reply; the proxy runs MODDONE on it.
- Scenario: a large answer over UDP.
- Consequence: MODDONE logs and counts it (often as NXDOMAIN, the answer section being empty) and runs CNAME validation on a partial chain; the client's TCP retry is logged and counted again.

## M59. Whether the observer's `client` is the PROXYv2 client or 127.0.0.1 is not established
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:83-86`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:288-289`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3291-3317`, `:3903-3916`
- What is wrong: the report's `client` is `qstate.mesh_info.reply_list.query_reply.addr` inside the Unbound behind the proxy. Behind `proxy-protocol-port`, Unbound's `comm_reply` holds both the transport peer and the PROXYv2 client; which one pythonmod's `addr` exposes is not established. Only the first `reply_list` entry is reported, and a response with no waiting client reports `""`, which the module turns into `127.0.0.1`.
- Scenario: forwarding Resolver, proxy on, an upstream blocks `bad.example` for LAN client 192.168.1.50.
- Consequence: if `addr` is the transport peer, every Upstream_Block line in `dnsbl.log` names 127.0.0.1; with several clients waiting only one is named. The tests build the report by hand and cannot show it.

## M60. When Unbound gives no reply the MODDONE pass is skipped
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:360-363`
- What is wrong: on `forward` returning None the state is forced to ERROR. Inside Unbound a resolution failure still runs MODDONE with `return_rcode` SERVFAIL, so the module logs its "reply" row and a SafeSearch CNAME name is still redirected (plant + restart).
- Scenario: a SafeSearch name slow or unreachable upstream beyond the proxy's 5 s.
- Consequence: SERVFAIL instead of the redirect/baked address; the reply row comes only from the servfail callback.

## M61. A UDP retransmit of an in-flight query runs the module again
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:565-573`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:353-358`
- What is wrong: Unbound's mesh merged a retransmitted query into the one in flight, so the module saw one query; the proxy spawns a task per datagram and calls `operate` for each.
- Scenario: a client retransmits while its query is in flight.
- Consequence: duplicate log rows and counter increments for decisions made after resolution (CNAME validation blocks). Whether the module de-duplicates was not checked.

## M62. Every upstream failure is flattened to "no reply from Unbound"
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:613-627`, `:642-659`, `:350`, `:362`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:350`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:362`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:613-627`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:642-659`
- What is wrong: descriptor exhaustion (`EMFILE` at `:621`), connection refused, a send error and a timeout all become `None`; the real `OSError` is discarded. The comment at `:621` says "the caller says so once"; the caller says it per query and never says what happened. Further detail: no descriptors (`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:621-622`), connection refused, send error, timeout, TCP connect failure and EOF mid-reply all produce the same line.
- Scenario: the proxy runs out of descriptors, or Unbound's port is closed. Further detail: the process runs out of descriptors, or Unbound is not running.
- Consequence: the operator investigates Unbound while the cause is the proxy's own descriptor limit or a refused connection. `tests/dns_proxy/test_hostile.py:179` checks the count of warnings, not the cause. Further detail: the operator looks at Unbound when the cause is the proxy's own descriptor limit, or cannot tell "refused at once" from "timed out". `tests/dns_proxy/test_hostile.py:179-203` pins this wording for `EMFILE`.

## M63. The observer's `_sock` is one module global although Unbound runs `init_standard`/`deinit` per worker thread
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:43-63`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:737`
- What is wrong: each later thread replaces `_sock` and leaks the previous descriptor; the first thread's `deinit` closes the socket the others still send on.
- Scenario: Unbound with more than one thread.
- Consequence: `threads - 1` leaked descriptors; reports dropped (swallowed `OSError`) during shutdown.

## M64. No total descriptor budget is stated or checked
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:89-90`, `:621-622`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:48-50`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:89-90`
- What is wrong: 512 upstream UDP sockets + 128 x 2 TCP + 3 per listen address + lingering TLS + module files, against whatever limit `daemon` inherits. Further detail: descriptors = 512 UDP upstream sockets + 128 client + 128 upstream TCP + 3 per listen address + observer + module files (sqlite, logs, kqueue watchers), about 800+. The process inherits whatever `daemon(8)`/rc gives it.
- Scenario: a limit of 1,024 (Linux default, tests) or a lowered limit, under load at both caps. Further detail: a soft limit of 1024 or lower.
- Consequence: forwards fail as SERVFAIL with a log line each, and accepts fail, before either cap is reached. Further detail: at the limit `_forward_udp` returns None with one generic "no reply from Unbound" line per query (cause invisible, feeds M8); `open()` inside the module starts failing too. `tests/dns_proxy/test_hostile.py:179` covers only the one-socket EMFILE case.

## M65. Unbound's loopback ports trust every local process
- Where: `src/usr/local/pkg/pfblockerng/pfblockerng.inc:12488-12490`, `src/usr/local/pkg/pfblockerng/pfblockerng.inc:3548-3551`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:613-629`, `:642-654`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:12488-12490` (PHP, outside the Python scope)
- What is wrong: Unbound accepts a PROXYv2 header from anyone who can reach `127.0.0.1:5353` and serves plain DNS on `127.0.0.1:5354` with no module. No secret or peer check exists between proxy and Unbound. Further detail: port 5353 accepts a PROXYv2 header from any local process.
- Scenario: any local unprivileged process queries port 5354, or sends its own PROXYv2 header to 5353 naming any client address. Further detail: a local process on the firewall sends a header naming another client.
- Consequence: DNSBL, SafeSearch and group policy are bypassed for that process; its queries appear under an address of its choosing and pass Unbound's ACL as that address. Further detail: it passes Unbound's ACL as, and is logged as, any client. Local processes on pfSense are mostly privileged already.

## M66. The observer report carries no query class; the proxy files it under IN
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:288-291`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:84-90`
- What is wrong: `query_info` defaults to class IN.
- Scenario: an upstream block on a CH-class query.
- Consequence: none visible today (the log line has no class column); the identity is incomplete.

## M67. `Frontend(module, parse_hostport(args.upstream), args.timeout)` sits between the two `try` blocks of `serve()`
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:741`
- What is wrong: a failure there is covered by neither cleanup.
- Scenario: `serve()` called with a namespace whose `upstream` did not go through `parse_args` (tests, any other caller).
- Consequence: the module is booted and never shut down (`deinit` not run, shim left installed, `sys.stderr` left as the module's queue-backed logger, so this failure's own traceback may never be written); no listener is closed.

## M68. In module mode every relayed reply must pass the proxy's own parser; a rejected reply becomes SERVFAIL
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:365`, `:377-381`, `:401`; `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:242-261`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:365`; `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:242-261`
- What is wrong: `--no-module` relays the same bytes untouched; module mode parses them first. Further detail: `dnswire.parse` raises on `rdata length mismatch` and parses obsolete types 3, 4, 7, 8, 9, 14 as names.
- Scenario: any Unbound reply the strict rdata layout check rejects (`rdata length mismatch` for types 2-9, 12, 14, 15 in a non-IN class, or other shapes not anticipated). No concrete rejected reply found. Further detail: a zone owner returns records (MINFO/MB with free-form rdata, a name-type record in a non-IN class) that Unbound passes through.
- Consequence: names that resolve through Unbound directly fail through the proxy; the two modes disagree on the same input. Further detail: names in that zone are unresolvable through the proxy though Unbound resolves them; each query costs a traceback in the log (feeds M8). Whether Unbound validates such rdata was not looked up.

## M69. Hostile packets are parsed, and the module run, outside Unbound's chroot
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:149-157`, `:734-736`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4061`
- What is wrong: the module ran inside Unbound, chrooted in `/var/unbound`. The proxy runs the same module plus a new wire parser and a TLS server as `unbound` with the whole filesystem visible, holding the DoT private key in memory.
- Scenario: any client-reachable flaw in the module, the codec or the TLS stack.
- Consequence: such a flaw yields the `unbound` account on the full filesystem rather than inside the chroot: a loss of containment.

## M70. TXT rdata is split with `shlex.split`, which is shell quoting, not zone-file quoting
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:340-344`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:273-282`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:7497-7503`; `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:340-345`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:273-282`; caller `src/usr/local/pkg/pfblockerng/pfb_unbound.py:7497-7505`
- What is wrong: `\DDD` is not decoded, an apostrophe outside quotes opens a quote, backslashes are consumed, and a string over 255 octets fails instead of becoming a second string. The legacy `python_control` TXT reply embeds the queried name, which with the shim can contain `"`, `'` or `\`. Further detail: `shlex` is POSIX shell quoting. Probe: `"a\065b"` yields the 6 octets `a\065b` (master file: `aAb`); unquoted `don't` raises; `"a"b"c"` yields one string; a trailing `; comment` becomes two extra strings; a string over 255 octets is refused (Unbound's parser splits long strings, from memory).
- Scenario: legacy DNS-TXT control enabled; a loopback client sends `python_control.x"y`, or the control message holds `'`, a backslash or exceeds 255 bytes. Further detail: `python_control_legacy` on; the control reply `'{}. 0 IN TXT "{}"'.format(q_reply, control_msg)` holds a backslash, a double quote or more than 255 octets; or a TXT query from localhost for `python_control.` plus a label containing `"` (kept raw by the shim, M17) or a long name.
- Consequence: `shlex.split` raises or mis-splits; `set_return_msg` returns False, the module sets MODULE_ERROR and the client gets SERVFAIL (after the command already ran) instead of the TXT; or the text differs from Unbound's. Further detail: different text returned, or `set_return_msg()` returns False, the module sets `MODULE_ERROR` and the client gets SERVFAIL where it used to get the control text. The legacy channel is off by default.

## M71. An RRSIG is attached only when its covered set was seen earlier in the same section
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:196-227`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:196-227`
- What is wrong: otherwise the RRSIG becomes an rrset of type `RRSIG`, counted in `an_numrrsets`, and it can be first. Unbound attaches signatures regardless of order. Also the minimum TTL is 0 for a message with no records. Further detail: (a) an RRSIG that precedes the RRset it covers (or whose set is in another section) becomes an rrset of its own with `type_str` "RRSIG" and counts in `an_numrrsets`; `rrsets[0]` may then be it. (b) `rep.ttl` is the minimum over all RRs including RRSIGs and all sections, and 0 for an empty reply; Unbound uses per-rrset TTLs and a non-zero value for an RR-less reply (memory).
- Scenario: a reply in which an RRSIG precedes the record it covers or covers a type absent from the section (a type RRSIG query, a truncated reply, the chase path at `pfb_dns_proxy.py:402` which concatenates the planted CNAME with the chase's answers). Further detail: a signed answer with the RRSIG first; an empty reply.
- Consequence: `rep.rrsets[0].rk.type_str` reads `RRSIG` (logged as the answer type) and `an_numrrsets > 1` turns true for a one-set answer, starting the module's CNAME walk (`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7551`); a block by CNAME or a logged address can differ. Further detail: `get_o_type` logs "RRSIG"; the module's `an_numrrsets > 1` CNAME-walk gate changes; TTL/type columns in the reply log differ.

## M72. The proxy accepts a compressed query name, including a pointer into the header
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:215-227`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:253`, `:260`, `:342`, `:353-360`
- What is wrong: the only pointer rule is "strictly backwards", so a name at offset 12 may point into the 12 header bytes, whose ID and flags the client chooses. Unbound's query parser rejects compression in a query name (from memory).
- Scenario: a query whose QNAME is `C0 00` with header bytes chosen to spell labels.
- Consequence: the module logs, counts and answers names that are not valid queries, and the echoed question is built from header bytes. No bypass found: a deferred query goes to Unbound, which answers FORMERR.

## M73. The TLS port is not checked against the two loopback ports the proxy reserves, or the Listen Port
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:84-87`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:733`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:12436-12442`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:84-87`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:732-733`
- What is wrong: PHP refuses a Listen Port of 5353/5354 but not a TLS port. Further detail: garbage in `tlsport` falls back to 853; with `tlsport` equal to `unbound/port` the DoT bind fails on every address with "Address already in use".
- Scenario: Resolver SSL/TLS Listen Port set to 5353 or 5354. Further detail: `unbound/tlsport` equal to `unbound/port`, or not a number.
- Consequence: the proxy's DoT listener and Unbound compete for 127.0.0.1:5353 (TCP); whichever loses fails to bind; if the proxy wins, its TCP forwards reach its own DoT listener. Further detail: DoT is off or on another port than the Resolver page shows; the only trace is per-address warnings, with no summary line that DoT is not served ("listening on" simply lacks the DoT entries).

## M74. A `<ca>` entry with an empty `<crt>` turns DoT off, where the docstring says the chain ends there
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:50-59` (`_ca_chain`, `_decode`); `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:50-59`
- What is wrong: `_decode` raises `DotConfigError` on empty text. Further detail: a CA entry with an empty or bad `crt` raises and turns DoT off entirely, where pfSense's `ca_chain()` appends what it has (memory); with duplicate `refid`s the dict keeps the last `<ca>`, pfSense's lookup takes the first.
- Scenario: a certificate whose `caref` names a CA entry without certificate text. Further detail: a config with an empty CA `crt`, or duplicate CA refids.
- Consequence: DoT is turned off entirely. Further detail: DoT off, or a different chain served than Unbound served.

## M75. A `caref` that names no `<ca>`, or a loop, ends the DoT chain silently
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:50-59`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:69-78` vs `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:97-99`
- What is wrong: the chain walk stops without a log line. Further detail: a `sslcertref` with no `<cert>` is a `DotConfigError`; a missing CA is silent.
- Scenario: the Resolver's certificate was issued by an intermediate whose CA entry was deleted. Further detail: the certificate's CA entry was deleted, or an intermediate is not in config.xml.
- Consequence: DoT serves an incomplete chain; strict clients fail validation; nothing is logged. Further detail: DoT is served with an incomplete chain and no line says so; clients that need the intermediate fail the handshake.

## M76. `_send()`, `_error()` and `_answer()` run outside `resolve()`'s `try`; an encode failure is not a SERVFAIL
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:380-382`, `:406-418`, `:465-468`, `:543-548`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:406-418`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:465-468`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:575-588`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:351`
- What is wrong: an exception while building the reply (`dnswire.encode` on a name or rdata the module produced, `struct.error` over 65,535 bytes) is not contained. `_tcp_client` catches only `OSError`. Further detail: anything `_send` raises (`_answer`/`_error` encoding errors, the `assert` at `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:351`) escapes `resolve()`.
- Scenario: the module hands back a message the encoder rejects. No triggering input found today. Further detail: the module returns a message the encoder rejects when serialising (a name `rr_from_text` accepted in rdata but `encode` cannot write), or sets `mesh_info.reply_list` to `None`.
- Consequence: UDP: no reply, one "query task failed" line. TCP/DoT: the connection closes without a reply and the exception goes to asyncio's handler, which logs to `py_error.log`, not the proxy's log. Further detail: UDP: no reply at all rather than SERVFAIL, one line `query task failed: <repr>` without traceback or query name. TCP: connection dropped.

## M77. `stop()` does not cancel or await TCP/DoT client handlers; one can call the module after `deinit()`
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:487-503`, `:653-654`, `:759-762`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:487-503`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:515-554`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:759-762`
- What is wrong: TCP/DoT handler tasks are not in `_tasks`; `stop()` closes their writers only, and `Server.wait_closed()` is not awaited. `serve` then runs `shutdown(module)`. The handlers are cancelled later by `asyncio.run`. On Python 3.11 `asyncio.wait_for` can swallow a cancellation when its inner future completes in the same loop turn (from memory). Further detail: `asyncio.start_server` handler tasks are not in `self._tasks`; `stop()` closes client writers and cancels only UDP tasks. `serve()` then runs `deinit` and `shim.uninstall()` (removing injected names from `builtins`); handlers are cancelled later by `asyncio.run`'s cleanup. A handler suspended in `wait_for` whose inner read already completed is not cancelled on Python 3.11 (from memory) and goes on into `self._operate(qstate, MODULE_EVENT_MODDONE)` on a de-initialised module.
- Scenario: shutdown with a TCP client's forwarded query in flight and Unbound's reply arriving in the same turn; or `serve(stop=...)` used inside a caller-owned loop that keeps running (as the tests do). Further detail: stop with a TCP client whose upstream reply is delivered while `shutdown()` blocks the loop.
- Consequence: the handler calls `module.operate(MODDONE)` after `deinit()` and after the shim removed its builtins: a `NameError` (caught, SERVFAIL plus an error line) or a write into queues whose workers have stopped. Further detail: rarely, a `NameError` traceback from `operate` at stop, or a module call that reopens SQLite through the synchronous fallback after `deinit` closed it.

## M78. The `spec is None` guard for a missing `pfb_unbound.py` never fires
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:451-456`
- What is wrong: `importlib.util.spec_from_file_location()` returns a spec for a `.py` path whether or not the file exists, so the "no pfb_unbound.py in ..." message is dead; the missing file surfaces as `FileNotFoundError` from `exec_module()`, which `main()` does not catch.
- Scenario: the proxy starts before `pfb_unbound.py` has been staged into `/var/unbound` (boot with `/var` on a RAM disk, first install).
- Consequence: a traceback in `dns_proxy.log` and exit 1 every 5 s until the file appears, instead of one clear line.

## M79. `stop()` unlinks the observer socket by path without checking it is its own; start replaces any socket there
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:437-444`, `:494-499`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:437-448`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:494-499`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:91-94`
- What is wrong: the socket is identified by path only. `serve_observer` unlinks whatever socket is at the path with no liveness check; `stop()` unlinks the path without checking that it is still the socket this process bound. Further detail: `serve_observer` does `lstat`, `unlink`, `bind`, `chmod` with no check that a live proxy owns the socket; `stop()` unlinks whatever is at the path.
- Scenario: two proxies overlap on one `--module-dir` (a restart with changed addresses or port, a manual second instance, an old instance the rc stop could not kill: `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4094`). B replaces A's socket; A then stops and unlinks B's. Further detail: two instances overlap (a start that bypasses `rc_stop`, a manual run, a supervisor respawn racing a slow stop, different or partly failing listen addresses); the older one's stop removes the newer one's socket file.
- Consequence: the survivor keeps a bound socket with no name; the observer's `sendto` gets ENOENT and swallows it; upstream-block detection is silently off until the next restart. Further detail: the survivor keeps a bound, unreachable socket; upstream blocks stop being logged and counted with no message (the observer swallows every `OSError`). The rc start runs `rc_stop || return 1` first.

## M80. The observer socket is bound with the umask's mode and only then set to 0600; `lstat`/`unlink`/`bind` is not atomic
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:437-449`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:437-456`; `tests/dns_proxy/test_upstream_observer.py:327`
- What is wrong: between `bind()` and `chmod()` the socket exists with the umask's mode; the stale-socket check and the unlink are separate path lookups. Further detail: `bind()` creates the file with mode `0777 & ~umask`; it is narrowed to 0600 afterwards. `lstat`, `unlink`, `bind`, `chmod` are separate steps on a relative path; `os.chmod` follows symlinks; the unlinked file may not be the one checked.
- Scenario: the proxy is started with a permissive umask. A local process sends a forged report in the window, or wins the race after `unlink` and binds its own socket at the path. Further detail: the service started with a permissive umask; or the proxy run with more privilege than the owner of `--module-dir` (no `--user`, M15) while another writer of the directory swaps the path between steps.
- Consequence: forged upstream-block log lines and counters; or `bind` fails and detection is off; or the other process receives Unbound's reports (client and query name). Under umask 022 and with the directory writable only by `unbound` and root, the parties who can do this already own the account. Further detail: a window in which any local user who can reach `/var/unbound` may send forged upstream-block reports (one forged row); a privileged proxy can be made to chmod 0600 or unlink a file of the attacker's choice. Under `daemon(8)`'s usual 022, and with the shipped launch (uid `unbound`, directory owned by `unbound`), nothing is exposed. The test asserts the final mode only.

## M81. An exception in `frontend.stop()` skips task cancellation and `shutdown(module)`
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:487-503`, `:759-762`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:487-503`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:759-762`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:130-135`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3963-3964`
- What is wrong: `serve()`'s `finally` runs `await frontend.stop()` then `shutdown(module)` with no nesting. In `stop()` the observer `os.unlink` suppresses only `FileNotFoundError` and comes before the task cancellation. Further detail: if `frontend.stop()` raises (for example `os.unlink` of the observer socket fails with anything but `FileNotFoundError`), query tasks are not cancelled and `shutdown(module)` is skipped; if `module.deinit` raises (`maxmindReader.close()` is unguarded), that exception replaces the one that ended `serve()`.
- Scenario: the observer socket cannot be removed at shutdown (permissions changed, read-only file system), or `stop()` is cancelled. Further detail: the module directory became unwritable or was replaced while the proxy ran; or `deinit` fails.
- Consequence: in-flight tasks are not cancelled, `module.deinit()` never runs (queues not drained, threads not stopped), the shim stays installed and `sys.stderr` stays the module's logger, so the explaining traceback is likely lost; exit is non-zero on a normal stop. Also `module.deinit()` raising turns a clean stop into exit 1. Further detail: the module's queued database writes and log lines are not flushed; the real cause of the stop is replaced by a secondary traceback; exit status 1 on a normal stop.

## M82. Observer reports are trusted for `qname` and `client` without validation
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:275-280`, `:288-291`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:2695-2696`, `:3497-3498`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:267-291`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:420-431`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:358-367`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3938`
- What is wrong: `qname` is accepted as any string of 1 to 1024 characters (newlines, commas, control characters) and passed to `shim.query_info` unchanged; `client` may be empty, which the module logs as `127.0.0.1`. Further detail: `client` is validated as an address, option data as hex, numbers as u16; `qname` is any non-empty string up to 1024 characters (any Unicode). Each callback failure is logged per report without a limit, unlike the malformed-report path (one warning).
- Scenario: anything running as `unbound` other than the observer sends `"qname": "x\n<forged log record>"` or `"client": ""`. Further detail: anything running as the socket owner (`unbound`, e.g. a compromised Unbound) sends well-formed reports with a forged client and name, or with a name that makes `inplace_cb_query_response` raise.
- Consequence: forged lines in the module's logs and reply database (which the GUI parses), and upstream-block events attributed to the firewall itself. Further detail: forged "Upstream_Block" rows and counters for any client and any name (the module reads only `qname_str`), i.e. log injection into `dnsbl.log`; one error line per datagram in the unrotated log. Low gain: same uid as the proxy.

## M83. Closing a writer during a DoT handshake leaves `StreamWriter._transport` as `None`
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:490-491`, `:536`, `:549-552`
- What is wrong: `Frontend.stop()` closes the raw transport; `SSLProtocol.connection_lost(None)` resolves the handshake waiter; `loop.start_tls()` returns `_app_transport`, which is `None` by then. The handler then waits 30 s in `readexactly`, and `writer.close()` in `finally` raises `AttributeError`, so `self._clients.discard(writer)` is skipped.
- Scenario: shutdown while a DoT client is mid-handshake.
- Consequence: today a late traceback at shutdown and a handler that outlives `stop()` by 30 s; a permanent slot leak if anything else ever closes a writer mid-handshake.

## M84. A DoT slot is released at `writer.close()` while the TLS transport can linger up to the shutdown timeout
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:549-554`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:536`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:551-552`
- What is wrong: closing an asyncio TLS transport waits for the peer's close_notify up to `ssl_shutdown_timeout` (30 s default, from memory); the descriptor outlives the slot. Further detail: a TLS transport waits for the peer's close_notify up to asyncio's `ssl_shutdown_timeout` (30 s default; only the handshake timeout is set), and `upstream.close()` is not awaited. "128" bounds handler slots, not sockets (asyncio internals from memory).
- Scenario: DoT clients that finish the handshake, go silent and never answer the shutdown. Further detail: DoT clients that connect, complete the handshake, half-close and never answer the shutdown, in a loop.
- Consequence: up to about twice the stated 128 connections hold descriptors and TLS state at once. Further detail: open descriptors exceed 2 x 128 by churn rate x 30 s; with the 512 UDP upstream sockets this is the path to `EMFILE`, after which UDP queries SERVFAIL and accepts stall.

## M85. The observer does not relay the "raw upstream response"; the proxy rebuilds one with empty sections
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:7`, `:14-16`, `:84-90`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:32`, `:291`; PR body "Upstream block detection"; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3918-3940`; PR body; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:30-34`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:267-291`; `tests/dns_proxy/test_integration_unbound.py:486-488`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3918-3945`
- What is wrong: the report carries client, qname, qtype, header flags and EDNS options. The proxy builds `DnsMsg(qinfo, flags, [], [], [])`. The module's handler reads only those fields today. Further detail: the observer sends five facts (client, qname, qtype, flags, EDNS options); the proxy rebuilds `shim.DnsMsg(qinfo, flags, [], [], [])`, a response with no records, and `_upstream_report` calls that "the raw response". qclass is dropped (always IN).
- Scenario: a module change that inspects the answer section in `inplace_cb_query_response`. Further detail: a later module change that looks at answer records in `inplace_cb_query_response` (for example a null-address signature).
- Consequence: "exactly as inside Unbound" holds only while the handler reads nothing else; such a change would see an empty section in proxy mode only. Further detail: today the callback reads only flags and options, so output matches; such a change would work inside Unbound and silently never fire in proxy mode, while every description says the callback gets the raw response.

## M86. `backlog=100` is below the cap of 128 and connections are accepted only when the loop runs
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:213`
- What is wrong: same backlog for every listener; nothing records overflow.
- Scenario: a burst of more than 100 new TCP/DoT connections while the loop is busy (M20).
- Consequence: the kernel drops SYNs silently; neither the cap log line nor anything else records it.

## M87. A failed query task logs `query task failed: <repr>` with no traceback, client or name
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:463-468`
- What is wrong: the line carries only the exception repr.
- Scenario: any unexpected exception in `_UdpServer._handle` outside `resolve`'s own `try`.
- Consequence: the client times out and the operator gets a line that cannot be acted on.

## M88. `ensure_stderr_sink` does not cover a writable directory whose `py_error.log` cannot be opened
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:104-108`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:1598-1609`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:104-108`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:1598-1609`
- What is wrong: the handler is installed only when the log directory is not writable. `init_standard()` can also end with no handler when the directory is writable but `py_error.log` cannot be opened and is not a regular file. Further detail: `init_standard` gives up after two `IOError`s from `logging.basicConfig` and installs its logger-backed `sys.stderr` regardless.
- Scenario: `py_error.log` is a directory, a dangling link, or on a full file system. Further detail: `LOG_DIR` is writable by `unbound`, but `py_error.log` cannot be opened or removed (it is a directory, immutable, or the file system is full).
- Consequence: the recursion the function exists to prevent (the logger's last-resort handler writing into the replaced `sys.stderr`) on the first module error message. `tests/dns_proxy/test_frontend_e2e.py:367` covers the missing-directory case only. Further detail: no root handler exists, so the first write to `sys.stderr` recurses through logging's last-resort handler: the endless recursion the docstring describes, in a case it does not cover.

## M89. `ensure_stderr_sink` tests the directory, and its root handler makes the module's `basicConfig` a no-op
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:104-108`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:1599-1609`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:12545-12546`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:104-108`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:1599-1609`
- What is wrong: the check is `os.access(LOG_DIR, W_OK)` after the drop to `unbound`. If the directory is not writable by `unbound` but `py_error.log` exists and is (PHP chowns the log files individually), a root handler on `sys.__stderr__` is installed and the module's later `logging.basicConfig(filename=py_error.log)` does nothing. Further detail: `logging.basicConfig(stream=...)` installs a handler, making the module's own `logging.basicConfig(filename=py_error.log)` a no-op. Independently, the module's `basicConfig` configures the root logger of the whole proxy process.
- Scenario: proxy runs as `--user unbound` on a box where `/var/log/pfblockerng` is root-owned. Further detail: `/var/log/pfblockerng` not writable by the user the proxy dropped to (the check runs after the drop).
- Consequence: module errors stop reaching `py_error.log` (the file the UI log viewer shows) and go to `dns_proxy.log`. Further detail: `py_error.log`, which the UI offers as the Python error log, stays empty and the module's errors go to `dns_proxy.log`; in the normal case asyncio's own warnings land in `py_error.log` in the module's format.

## M90. `rr_from_text` accepts only `name ttl IN type rdata` with five types; `default_ttl` is never used
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:366-380`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:260-285`
- What is wrong: Unbound's parser accepts a missing TTL (using `default_ttl`), a missing class and every type.
- Scenario: a module version that appends `"{} IN A {}"` or an MX/PTR/NS record. The shipped module writes only the accepted form today.
- Consequence: `set_return_msg` returns False, the module sets MODULE_ERROR, the client gets SERVFAIL where Unbound would answer.

## M91. `proxy_endpoints()` and `proxyv2.header()` run before the `try`/`finally` in the TCP handler
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:530-532`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:515-531`
- What is wrong: the writer is not yet tracked; if either call raises, the writer is never closed. On Python 3.11 asyncio does not close the transport of a handler that died (3.12+ does, from memory). The UDP path has the same calls inside its `try`. Further detail: the `finally` that closes `writer` does not cover them; the UDP path has the same calls inside `try/finally` (`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:577-588`).
- Scenario: an address `ipaddress` rejects, or a family the code does not expect. No such input found today. Further detail: `ipaddress.ip_address` or `proxyv2.header` raises `ValueError` for a peer or local address they cannot parse.
- Consequence: a descriptor leaked per such connection, uncounted by the cap. Further detail: the accepted connection is never closed (descriptor held until the peer goes away); "Unhandled exception in client_connected_cb".

## M92. Listener sockets not yet handed to asyncio stay open when `serve_listeners()` fails partway
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:479-484`, `:487-503`, `:741-749`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:470-485`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:728-744`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:759-762`
- What is wrong: if `start_server` or `create_datagram_endpoint` fails for one listener, `frontend.stop()` closes only sockets already wrapped; the remaining `Listener` sockets (and all DoT listeners when the first call fails) are never closed. The pre-boot failure path at `:737-740` does close them. A non-`OSError` from `serve_observer` stops a proxy that is already serving. Further detail: raw `listeners`/`dot_listeners` sockets are closed only on the pre-boot failure path (`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:737-740`). Sockets not yet handed to asyncio are not in `_servers`/`_udp`, so `stop()` does not close them; the DoT listeners are never closed when the plain `serve_listeners` call fails.
- Scenario: resource exhaustion during start; `start_server` raises for the second address. Further detail: `asyncio.start_server` or `create_datagram_endpoint` raises for the second address.
- Consequence: in the daemon the process exits and the kernel cleans up; in an embedding or test process the bound sockets leak. Further detail: leaked bound sockets until process exit; in a host that calls `serve()` (the tests) the port stays taken.

## M93. `install()` leaves the shim half installed when `os.chdir(module_dir)` fails
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:437-449`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:119`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:437-449`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:114-127`
- What is wrong: `install()` records `_saved`, injects about 45 names into `builtins` and inserts into `sys.path` before `os.chdir(module_dir)`, all outside the `try` that calls `uninstall()`; `boot()` also calls `install()` before its own `try`. Further detail: `install()` sets `_saved`, injects the builtins, inserts into `sys.path` and calls `os.chdir` before its `try`; `boot()` calls `install()` outside its own `try`.
- Scenario: `--module-dir` does not exist or is not searchable by the dropped user. Ran it: after the failed call `_saved` was set, `builtins.module_qstate` existed, and a second `install()` on a valid directory raised "shim already installed". Further detail: `--module-dir` missing or not searchable by the user the process dropped to (`chdir` runs after `drop_privileges`).
- Consequence: in production the process exits (traceback, relaunch loop); in a test session or any in-process retry one failure poisons later boots with a misleading error. `test_install_failure_leaves_nothing_behind` covers only a failing import. Further detail: daemon: traceback, exit 1, relaunch every 5 s. Host process: the next `install()` raises "shim already installed; uninstall() first", hiding the real cause. `tests/dns_proxy/test_unbound_shim.py:346` covers only a failing import.

## M94. The observer sends client address and query name to whatever is bound at `pfb_upstream.sock`
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:41`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:84-92`
- What is wrong: no check of who owns the socket.
- Scenario: the proxy is down, or runs `--no-module` (no socket made) while Unbound still loads the observer; another process with write access to `/var/unbound` binds that name.
- Consequence: that process receives a live per-client DNS query log.

## M95. The DoT private key is written to a file under the default temp directory and survives a kill
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:102-133`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:724`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:102-113`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:756`
- What is wrong: the key is written under `tempfile.gettempdir()` (honours `TMPDIR`) so `load_cert_chain` can read it, then unlinked, not overwritten; removed only by the context manager. `DotSettings` (key PEM) also stays referenced by `serve()` for the life of the process although only the port is used afterwards. Further detail: the key is written to `$TMPDIR` as root and removed by the context manager, before the SIGTERM handler exists (handlers are installed only after everything is up). `DotSettings.key_pem` stays referenced by `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` in `serve()` for the whole process life, after the drop to `unbound`.
- Scenario: every start with `--dot`; KILL from the rc script (`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4091`), a crash or power loss inside the window. Further detail: a TERM/KILL (rc stop, KILL at 5 s, `restart_service` racing a start) or power loss between write and exit.
- Consequence: key material touches persistent storage where `/tmp` is not a RAM disk; `pfb-dot-*/key.pem` (0600 in a 0700 directory) can be left on disk; key bytes held in memory beyond need. Further detail: plaintext `key.pem` left in `/tmp/pfb-dot-*` (0600 root in a 0700 dir) until `/tmp` is cleaned; key bytes kept in the unprivileged process. The key is already in `config.xml`; the window is milliseconds.

## M96. The observer dereferences `reply_list.query_reply.addr` directly where the module uses `getattr` with a fallback
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:83-86` vs `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3903-3915`
- What is wrong: the module falls back to 127.0.0.1 when `query_reply` or `addr` is missing.
- Scenario: a mesh state whose first reply entry has no `query_reply` or no `addr` (whether pythonmod can hand such an entry is not checked).
- Consequence: inside Unbound the block is logged against 127.0.0.1; through the observer the report raises, is warned once, and this and every later such block is lost silently.

## M97. `pfb_upstream_observer.py` is staged with the shipped files but is not part of the module fingerprint
- Where: `src/usr/local/pkg/pfblockerng/pfb_unbound.py:653`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:331`; `pfblockerng.sh:404`
- What is wrong: a change to the observer alone is not detected as drift.
- Scenario: a package update changes only the observer.
- Consequence: Unbound keeps running the old observer until something else restarts it; its report format and the one the proxy parses can differ, and every report is dropped as malformed (warned once).

## M98. In proxy mode a changed module fingerprint still takes the full "Resolver restart required" path
- Where: `src/usr/local/pkg/pfblockerng/pfblockerng.inc:12608-12616`, `src/usr/local/pkg/pfblockerng/pfblockerng.inc:13538-13543` (PHP, outside the Python scope); `src/usr/local/pkg/pfblockerng/pfb_unbound.py:1767-1770`
- What is wrong: only the proxy loads the module, yet Unbound is restarted.
- Scenario: a package update changes `pfb_unbound.py` while the proxy hosts it.
- Consequence: Unbound is restarted (cache lost, DNS down) and the proxy after it. The marker itself converges (the proxy's `init_standard()` rewrites it at boot).

## M99. While the Resolver is moved, edits to its Network Interfaces or SSL/TLS Service are overwritten on the next apply
- Where: `src/usr/local/pkg/pfblockerng/pfblockerng.inc:12479-12486` (PHP, other side of `--dot`)
- What is wrong: `active_interface` and `enablessl` are forced without comparing to the snapshot; the help text warns only about Custom options.
- Scenario: proxy on; operator ticks "Enable SSL/TLS Service" or picks interfaces in Services > DNS Resolver and saves.
- Consequence: the next apply sets the interface back to Localhost and deletes `enablessl`; the snapshot keeps the old values, so `--dot` is not added; input lost with no notice.

## M100. Proxy log lines carry no time
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:78-80`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4061`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:78-80`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4061`; `www/pfblockerng/pfblockerng_log.php:76-78`
- What is wrong: the format is `pfb_dns_proxy <level>: <msg>`; `daemon -o` adds no timestamp (from memory of daemon(8)). Further detail: `_log` prints `pfb_dns_proxy <level>: <msg>` only; `daemon -o` adds no timestamps and `daemon -r` appends every restart to the same file. The viewer's `logs` array does not name `dns_proxy.log`.
- Scenario: operator reads `dns_proxy.log` after an outage. Further detail: any event the docstring says is reported by "one error line": DoT off, an address skipped, upstream-block detection off, overload, no reply from Unbound.
- Consequence: cannot tell when an address was skipped, DoT went off or a limit was hit, or order events against `pfblockerng.log`; restart loops produce identical undated lines. Further detail: the person who can fix it is not told in the GUI, and whoever opens the file over SSH cannot tell which start or hour a line belongs to.

## M101. `dns_proxy.log`, the proxy's only output channel, is not in the Log Browser's file list
- Where: `src/usr/local/pkg/pfblockerng/pfblockerng.inc:3566`; `src/usr/local/www/pfblockerng/pfblockerng_log.php:76-78`
- What is wrong: the list names files one by one and has no `dns_proxy.log`.
- Scenario: any warning or error the proxy prints (skipped address, DoT off, observer off, client limits, no reply from Unbound).
- Consequence: an operator using the GUI never sees the proxy's messages; needs a shell.

## M102. On a failure after `bind()` (chmod or endpoint creation) the observer socket file is left behind
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:445-455`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:437-456`
- What is wrong: the socket is closed but its file stays. Further detail: the `except` closes the socket and leaves the file with the umask's mode; `stop()` unlinks only when `_observer` is set. A second `serve_observer` call overwrites `_observer` and leaks the first transport and file.
- Scenario: chmod refused. Further detail: `chmod` fails, or `create_datagram_endpoint` fails.
- Consequence: stale socket file; the observer's reports get ECONNREFUSED and are dropped silently. The next start replaces it. Further detail: a dead socket file stays in the module directory; `serve()` logs "upstream-block detection is off" and never removes it.

## M103. The DoT handshake depends on asyncio scheduling internals
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:534-536`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:533-536`
- What is wrong: the code relies on the first step of the `client_connected_cb` task running before the transport's first read, and on `StreamWriter.start_tls()` not yielding before it pauses reading. If the ClientHello lands in the `StreamReader` buffer first, `start_tls` waits for bytes already consumed. The comment names the assumption; nothing enforces it. Further detail: asyncio documents no such guarantee (the code comment states the reliance). Traced to hold in CPython 3.11 and 3.14 by implementation.
- Scenario: a different event loop (uvloop), an eager task factory, a later CPython that reorders `connection_made`/`add_reader`, or any `await` added above line 536. Further detail: a different event loop (uvloop), an eager task factory, or a future CPython that changes when the first read is scheduled.
- Consequence: every DoT handshake hangs until the 10 s timeout; DoT is dead while plain DNS works. Further detail: every DoT handshake stalls until the 10 s timeout: DoT dead while plain DNS works. `tests/dns_proxy/test_dot.py` would catch a break on CI's Python.

## M104. DoT is bound on every `--listen` address, including one whose plain bind was skipped
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:732-733`
- What is wrong: `bind_all(listen, dot.port)` uses `listen`, not the bound list.
- Scenario: an address has port 53 taken by another process but 853 free.
- Consequence: DoT served on an address where plain DNS is not; visible only by comparing the "listening on" entries.

## M105. IPv6 addresses are printed as `host:port` without brackets
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:225`, `:750`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:225`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:750-751`
- What is wrong: `::1:53`, `cannot listen on 2001:db8::1:53`. Further detail: no bracket form.
- Scenario: default install (the rc script always passes `--listen ::1`). Ran with `--listen ::1`: `listening on 127.0.0.1:45393, ::1:45393`. Further detail: the default start: `::1` is always a listen address.
- Consequence: ambiguous address in every "listening on" and "cannot listen" line. Further detail: the log reads `listening on 127.0.0.1:53, ::1:53`, and `2001:db8::1:53` cannot be told from an address ending in `:53`; same in `cannot listen on ...`. Display only.

## M106. `--no-module` does not "forward every query"
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:18`, `:334-344`, `:687`; issue Modes table
- What is wrong: before the `module is None` branch the proxy drops QR packets, answers FORMERR itself for `qdcount != 1` or more than 8 other records, and FORMERR for anything `dnswire.parse` rejects. The long docstring (`:26`) is accurate; the short help and the issue are not.
- Scenario: a query Unbound would answer but the proxy's parser or the 8-record limit rejects.
- Consequence: the proxy makes its own decisions in the mode documented as having none.

## M107. The client address handed to the module has its IPv6 scope id removed
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:163-176`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:543`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:582`
- What is wrong: the scope is stripped before the module sees the client.
- Scenario: a client on a link-local address (`fe80::...%em1`); needs a wildcard or hand-set listener (PHP excludes link-local listen addresses).
- Consequence: two clients with the same link-local address on different interfaces are one client in the reports. What Unbound shows for such a client is not checked.

## M108. A bind failure from `socket.gaierror` is reported with `os.strerror()` of an `EAI_*` code
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:201`, `:220-226`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:200-227`
- What is wrong: `os.strerror(exc.errno)` is applied to every `OSError`; `gaierror.errno` is an EAI code. On Linux it is negative; on FreeBSD `EAI_NONAME` is 8 (from memory), which reads "Exec format error". Further detail: `os.strerror(exc.errno)` is applied to every `OSError`, including `socket.gaierror`, whose `errno` is an EAI code. `ListenError` promises "the message names the address and says why". `exc.strerror` would be right here. `UnicodeError` (host failing IDNA encoding) is re-raised as is.
- Scenario: `--listen` with a host name, a malformed address, or a scoped address whose interface does not exist. Ran on Linux: `cannot listen on fe80::1%nosuchif0:0: Unknown error -2`. The PHP side passes only literal unscoped addresses. Further detail: `--listen` holds something that is not a literal address (`--listen lan`, `999.1.1.1`, a typo, a scoped address whose interface is gone). Probe: `cannot listen on no-such-host.invalid:5300: Unknown error -2`; on FreeBSD EAI_NONAME is 8, which reads "Exec format error" (from memory).
- Consequence: the one log line the operator gets states a false cause. Further detail: the operator reads a false cause. PHP filters addresses with `is_ipaddr`, so no caller does it today.

## M109. `--port` has no range check; an out-of-range port is an uncaught `OverflowError`
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:204-239`, `:672-673`, `:689-692`, `:765-771`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:204-227`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:672-673`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:689-692`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:765-771`
- What is wrong: argument validation covers `--upstream` only. `OverflowError` is not an `OSError`, so `bind()` re-raises it, and neither `bind_all()` nor `main()` catches it. Further detail: `--port` is `type=int`. `bind()` raises `OverflowError`, which is not an `OSError`, so it is neither a `ListenError` nor caught by `main()`. `--upstream` is validated at parse time with a usage error; `--port`, `--timeout` and `--listen` are not.
- Scenario: `--port 70000` or `--port -1`. Ran it: `OverflowError bind(): port must be 0-65535.` PHP validates the port it passes. Further detail: `--port 70000` or `--port -1`. Probe: `OverflowError: bind(): port must be 0-65535.`
- Consequence: traceback and exit instead of `cannot listen on ...`, then the 5 s relaunch loop. Further detail: a traceback and exit 1 instead of the documented one-line error or a usage message; under `daemon -r` it repeats every 5 s. The rc generator validates the port.

## M110. `boot()`/`shutdown()` do not undo logging handlers, the working directory or already-started threads
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:104-108`, `:111-135`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:463-481`; `tests/dns_proxy/test_frontend_e2e.py:373-381`
- What is wrong: `ensure_stderr_sink()` adds a root logging handler that stays; `install()` changes the working directory; `init_standard()`'s `logging.basicConfig(filename=...)` handler stays. After a failed `init_standard()` the threads it started keep running with the injected builtins removed.
- Scenario: a second boot in the same process (tests), or a boot that fails after the watcher threads started.
- Consequence: second boot: `logging.basicConfig` is a no-op, so the error log still goes to the first handler's target. Failed boot: daemon threads raise `NameError` until the process exits.

## M111. `--timeout` is an unvalidated float; `Frontend` is constructed between the two `try` blocks
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:625`, `:647-654`, `:678`, `:741`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:678`, used at `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:625`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:647-654`
- What is wrong: `type=float` with no bounds: 0, negative, `nan` and `inf` are accepted. `Frontend(module, parse_hostport(args.upstream), args.timeout)` sits between the two `try` blocks in `serve()`, so if it raises, listeners are not closed and a booted module is not shut down. Further detail: an unchecked float.
- Scenario: `--timeout 0` or negative; `--timeout inf`/`nan`; a caller of `serve()` with an unchecked namespace. Ran `--timeout nan`: accepted, started. The rc script passes no `--timeout`. Further detail: `--timeout 0` or `-3`: every wait expires at once. `--timeout inf`: a silent Unbound pins slots for ever. `nan`: behaviour not traced.
- Consequence: with 0 or negative every forwarded query is an instant SERVFAIL logged as "no reply from Unbound" with nothing naming the setting; with `inf` slots never free and all UDP is eventually dropped. Further detail: 0/negative: every forwarded query is SERVFAIL plus a "no reply from Unbound" line, the cause named nowhere. `inf`: after 512 unanswered queries UDP is dead; TCP slots never freed. The rc script passes no `--timeout`.

## M112. `parse_hostport` accepts strings that are not HOST:PORT
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:179-183`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:179-183`
- What is wrong: `rpartition(":")` plus bracket stripping: `"::1"` gives `(":", 1)`, `"[]:53"` gives `("", 53)`, `"[x:53"` gives `("x", 53)`; `not host` is tested before brackets are removed. Further detail: `"::1".rpartition(":")` gives host `":"`, port 1; `"2001:db8::5353"` gives host `2001:db8:` port 5353; `]:53` gives host `''`; `port.isdigit()` accepts non-ASCII digits (`1.2.3.4:٥٣` gives port 53); a host name is accepted and resolved per query through the system resolver, which on this box is the proxy itself. No address validation.
- Scenario: `--upstream ::1` (IPv6 loopback without a port). Further detail: `--upstream` with an unbracketed IPv6 address, `]:53`, or `unbound.lan:5353`.
- Consequence: start succeeds; every forwarded query fails to connect and is answered SERVFAIL, instead of a usage error at start. Further detail: the proxy starts, listens, and answers SERVFAIL to everything with only per-query warnings; or silently talks to a default local address while the start line prints the text as typed; or each UDP forward asks the proxy for the name it needs in order to forward.

## M113. `DotSettings` has the default dataclass `repr`, which prints `key_pem`
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:28-32`
- What is wrong: no `field(repr=False)`.
- Scenario: any future log line, assertion message or debugger output that formats the settings object.
- Consequence: the Resolver's private key in a log. Nothing formats it today.

## M114. A wildcard or empty `--listen` is accepted; UDP replies leave from the kernel-chosen source
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:210-213`, `:575-584`, `:672`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:3966-3970`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:210-213`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:672`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:725`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:578-584`
- What is wrong: replies go out with `sendto` on the listening socket and the PROXYv2 destination is the socket's own name. The PHP comment says the proxy cannot serve a wildcard, and PHP never passes one. Further detail: `args.listen` is `['']`, which is truthy, so the 127.0.0.1 default does not apply; `bind('', 0)` is `0.0.0.0`. Further detail: no per-datagram destination address handling.
- Scenario: `--listen 0.0.0.0`, `::` or `''` by hand on a multi-homed box. Ran `--listen ''`: started, printed `listening on :45392`. Further detail: `--listen ''` (an unset shell variable in a hand-written command). Further detail: `--listen 0.0.0.0` on a multi-homed box.
- Consequence: some clients get replies from the wrong source address and discard them; Unbound is told the destination was `0.0.0.0`; no warning. Further detail: the proxy serves on every IPv4 address of the firewall, WAN included; the start line reads `listening on :53`. PHP filters with `is_ipaddr` first. Further detail: the reply can come from another address than the one queried. The rc bakes specific addresses.

## M115. `uninstall()` leaves modules imported from the module dir in `sys.modules`
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:437-481`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:130-135`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:57`; `tests/dns_proxy/conftest.py:21-25`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:463-481`
- What is wrong: `sys.modules["pfb_unbound"]` is restored but `pfb_dnsbl_regex_rules` (and any other module imported from the directory) stays cached under its bare name; a later `install()` from another directory reuses it. Further detail: it restores `pfb_unbound` in `sys.modules` but leaves what the module imported from the module dir (`pfb_dnsbl_regex_rules`) cached; `sys.path.remove` drops the first equal entry, which is the inserted one only while nothing was inserted before it.
- Scenario: one process boots twice from different module dirs (the test suite does this in every test; the repo-wide conftest imports its own copy first). Further detail: a later `install()` from another directory.
- Consequence: the second boot runs the new `pfb_unbound.py` against the first directory's `pfb_dnsbl_regex_rules.py`; a test that passes alone can fail in another order. Production boots once. Further detail: the stale copy is reused.

## M116. `sec_status_secure = 4` does not match Unbound's enum, and the test compares the shim only with the repository stub
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:66-70`; `tests/dns_proxy/test_unbound_shim.py:62-69`
- What is wrong: Unbound's enum: unchecked 0, bogus 1, indeterminate 2, insecure 3, `secure_sentinel_fail` 4, secure 5. The constants test checks one stand-in against another.
- Scenario: the module starts using `sec_status_secure`, or a value crosses to a component holding the real number.
- Consequence: a status the module believes is "secure" is Unbound's "sentinel fail". No effect today: the module imports only `indeterminate` and `insecure`, and the shim never interprets `rep.security`.

## M117. The TCP forwarder takes the next framed message whatever its id; the UDP forwarder checks the id
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:604-606` vs `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:653-654`
- What is wrong: no id match on the TCP path.
- Scenario: Unbound (or anything on the upstream port) sends a frame that is not the answer to the pending query.
- Consequence: the TCP/DoT client is handed a reply with another id; in module mode it is parsed and run through MODDONE as if it answered this query. Today a timed-out connection is closed, so a late answer cannot arrive on it. No test covers TCP (`tests/dns_proxy/test_hostile.py:374-395` is UDP only).

## M118. The TCP and UDP sockets of one listener get different `IPV6_V6ONLY` and `SO_REUSEADDR`
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:204-227`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:210-219`
- What is wrong: `socket.create_server(..., family=AF_INET6)` sets `IPV6_V6ONLY` and `SO_REUSEADDR`; the UDP `socket.socket()` gets neither (platform default: Linux 0, FreeBSD 1). Further detail: TCP comes from `socket.create_server` (sets `SO_REUSEADDR` and, for `AF_INET6`, `IPV6_V6ONLY=1`); the UDP socket is a bare `socket()` + `bind()` with the platform default (dual-stack on Linux, v6-only on FreeBSD unless `net.inet6.ip6.v6only=0`).
- Scenario: `--listen ::` or `--listen 0.0.0.0 --listen ::` on a host where `v6only` defaults off. PHP never passes a wildcard. Further detail: `--listen 0.0.0.0 --listen ::` on Linux. Probe: the second address fails with `Address already in use` whichever comes first; with `::` alone, UDP serves IPv4 clients and TCP does not.
- Consequence: UDP `::` collides with UDP `0.0.0.0` (EADDRINUSE) so the whole `::` listener is skipped, TCP included; or UDP serves v4-mapped clients that TCP on the same address refuses. Further detail: one of the two wildcards is skipped with a warning (its TCP closed as well), or UDP and TCP of one listener serve different families. The PHP side passes explicit addresses only; `proxy_endpoints()` handling a "dual-stack wildcard" shows the case is meant to work.

## M119. A module that asks for a restart without replacing the message gets the chase discarded
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:356-382`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:414-415`
- What is wrong: `relay` is set when MODDONE leaves `return_msg` untouched, also when the state is `MODULE_RESTART_NEXT`. If the upstream reply is a lone CNAME, `_chase_cname` accepts it as "planted", chases, runs MODDONE again, and `_send` returns the stale upstream bytes.
- Scenario: a module that restarts without replacing the message; the shipped module always plants a new one.
- Consequence: the client gets the un-chased reply while the module logged the chased one.

## M120. Relay is chosen by object identity plus rcode equality; in-place edits of the upstream message are not detected
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:371-374`
- What is wrong: edits by the module to the same `DnsMsg` (`rep.security`, `rep.flags`, section lists) are not seen and Unbound's bytes are relayed.
- Scenario: a future in-place edit of the upstream message; today the module edits in place only messages it built itself.
- Consequence: such an edit is silently dropped.

## M121. `udp_inflight` is not decremented for a task cancelled before its first step
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:500-503`, `:565-588`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:460-463`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:487-503`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:572-573`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:575-588`
- What is wrong: the counter is incremented in `datagram_received` and decremented in the coroutine's `finally`, which is entered only once the coroutine has started. Further detail: the counter is incremented in `datagram_received` and decremented in a `finally` inside the coroutine; a task cancelled before it first runs never enters the `try`.
- Scenario: `stop()` right after datagrams arrived (only `stop()` cancels tasks today). Further detail: `stop()` cancels tasks spawned in the same loop iteration; today only at shutdown.
- Consequence: the counter stays above zero; harmless at process exit. A `Frontend` stopped and reused starts with slots taken; a future cancel path (per-query deadline) would leak slots until the cap drops every query. Further detail: none today; a `Frontend` reused after `stop()`, or any other cancellation path, would leak slots toward the 512 cap.

## M122. `_error` ORs `rcode` into the flags unmasked
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:252`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:408-417`
- What is wrong: a module `return_rcode` above 15 sets Z/AD/CD or higher bits in the reply header.
- Scenario: a module that sets an rcode above 15; the shipped module sets only 0 and 3.
- Consequence: wrong header bits in the reply.

## M123. `--upstream` with a non-ASCII digit port passes `isdigit()` and fails in `int()`
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:179-183`, `:689-692`
- What is wrong: `127.0.0.1:²` gives `invalid literal for int() with base 10: '²'` instead of `expected HOST:PORT`.
- Scenario: typo or pasted text. Ran it.
- Consequence: unclear error text; exit 2 as it should be.

## M124. `--port 0` is accepted and binds a random port
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:219`, `:673`
- What is wrong: no check or help text; tests rely on it.
- Scenario: operator or a script passes `--port 0`. Ran it: `listening on 127.0.0.1:45973`.
- Consequence: the proxy "listens" on a port no client uses; only the `listening on` line shows it.

## M125. `dnswire` text parsing is looser than a zone-text parser
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:163-165`, `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:351`, `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:358-359`, `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:372`
- What is wrong: `isdigit()`/`int()` accept non-ASCII digits in `\DDD` and TTL; `int()` in SOA accepts `+1`, `1_0`; `IPv6Address` accepts a `%scope`; a name without a trailing dot is taken as absolute.
- Scenario: garbage in the SafeSearch CSV or ini that Unbound would refuse.
- Consequence: it is encoded here.

## M126. `boot()` records the stderr to restore before it knows the install will succeed
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:118-119`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:440-441`
- What is wrong: a second `boot()` without `shutdown()` overwrites `_stderr_before_boot` with the module's logger object, then `install()` raises "already installed"; the later `shutdown()` restores `sys.stderr` to the logger.
- Scenario: only tests can reach it today.
- Consequence: stderr stays redirected for the rest of the process.

## M127. A repeated `--listen` address is reported as a bind failure
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:230-239`
- What is wrong: `cannot listen on 127.0.0.1:53: Address already in use` although the port is held by the same process.
- Scenario: `--listen 127.0.0.1 --listen 127.0.0.1`. Ran it. PHP removes duplicates (`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4010`).
- Consequence: misleading warning.

## M128. `--pfsense-config` without `--dot`, and `--module-dir` with `--no-module`, are ignored without a word
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:681-687`, `:724`, `:736`
- What is wrong: documented for `--no-module`; not for `--pfsense-config`.
- Scenario: operator passes `--pfsense-config X` and expects DoT.
- Consequence: no DoT, no message.

## M129. The PR body's verification statements are not reproducible at this head
- Where: PR body "Evidence" (`pfb-body.md:36-50`)
- What is wrong: "`run-gates.sh --diff origin/devel` at `7d2b3b7fa`: GATES: PASS" names a commit that is not the reviewed head `8ce115ea`. The smoke, UI and DNS Redirect results are RUN_IDs with no artefact in the repository (the redirect probe is "not committed"). "Every step ... has a red→green proof", "7-model review", "gate records map each one" point outside the checkout; no executed command and output tail is pasted (project rule: workflow.md Evidence).
- Scenario: a reviewer relies on the Evidence section.
- Consequence: the gate result covers an older tree; nothing shows the head passed (M133 is the kind of failure a gate run at head would show). The smoke file does exist with 16 tests.

## M130. `--upstream` accepts a host name, resolved per connection or query through the box's resolver, which is this proxy
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:179-183`, `:618-620`, `:647-649`
- What is wrong: `open_connection` / `create_datagram_endpoint` call `getaddrinfo` each time.
- Scenario: `--upstream localhost:5353` on a box with a changed hosts lookup order, or any real name. PHP always passes `127.0.0.1`.
- Consequence: each forwarded query waits on a lookup that is itself a forwarded query.

## M131. The comment "a pointer must point strictly backwards, so a loop is impossible by construction" is false
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:201-202`; `tests/dns_proxy/test_dnswire.py:178`
- What is wrong: a pointer to an earlier label that runs forward into the same pointer is a loop of backward hops only (`01 61 C0 0C` at offset 12). The loop ends because `wire_len` passes 255 or hops pass 127.
- Scenario: a hostile packet with such a name.
- Consequence: none observed beyond a bounded parse and a `WireError`; a later change relaxing the length or hop bound would rely on a property that does not exist.

## M132. "Unbound never relays upstream EDE and forces RA=1/AA=0 on every reply" is evidenced for two cases under default configuration only
- Where: PR body; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:30-31`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:9-10`; `tests/dns_proxy/test_integration_unbound.py:655-673`
- What is wrong: the pinning test covers two NXDOMAIN verdicts, one forward zone, `ede:` unset. "Every reply ... AA clear" is not true of Unbound in general (local-zone and auth-zone answers carry AA).
- Scenario: a pfSense configuration with `ede: yes`, or other reply classes.
- Consequence: if any configuration relays the signals, the stated reason for the observer is wrong there; no user-visible defect by itself.

## M133. The skip allowlist lists two of the four `NEEDS_ROOT` cases
- Where: `tests/dns_proxy/test_privilege_drop.py:254-258`; `tests/skip-allowlist.txt:80-81`; `scripts/check_skip_allowlist.py:92`, `:188`, `:191`; `tests/dns_proxy/test_privilege_drop.py:34`, `:254-256`; `tests/skip-allowlist.txt:79-81`; `.github/workflows/test.yml:158-168`
- What is wrong: the two `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir[nobody]`/`[root]` cases carry the same skip and are not listed; the checker matches ids exactly and also flags allowlisted ids never skipped. Further detail: `NEEDS_ROOT` is applied to two parametrized tests. The allowlist lists only `test_the_real_process_serves_as_the_named_user_and_its_files_belong_to_that_user[nobody|root]`; `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir[nobody]` and `[root]` are absent (`grep -c` gives 0). Rule: testing.md L70 "A skip not on the file fails"; CONTRIBUTING L217-232.
- Scenario: any non-root run followed by the "Skip allowlist" step (the `pytest` CI job); or a root run. Further detail: CI runs `uv run pytest` as a non-root user, then `scripts/check_skip_allowlist.py`.
- Consequence: the gate reports two unlisted skips and CI fails for a non-product reason; on a root host the two listed entries are never skipped, so the two environments cannot both be clean. Further detail: the "Skip allowlist" step should exit 1 on every run; if CI is green, the checker is not seeing these ids or the gate was not run at this head.

## M134. The test hang guard raises a one-shot `TimeoutError`, which the code under test catches
- Where: `tests/dns_proxy/hang_guard.py:19-27`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:377`, `:541`, `:547`, `:626`, `:655`; `tests/dns_proxy/test_connection_limits.py:101`, `:120`, `:204`, `:238`, `:262`; `tests/dns_proxy/test_hostile.py:243`; `tests/dns_proxy/hang_guard.py:22-31`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:541`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:547`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:626`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:655`; `tests/dns_proxy/test_connection_limits.py` `_until_closed`, `_slot_freed`; `tests/dns_proxy/test_no_module.py:188`; `tests/dns_proxy/test_hostile.py:243-256`
- What is wrong: the alarm (`setitimer`, no interval) raises `TimeoutError` from a signal handler in the main thread. `TimeoutError` is an `OSError` and an `Exception`, which the proxy (`except OSError: pass`, `except (TimeoutError, OSError)`, `except Exception`), the observer, asyncio's callback handler and some test helpers catch on purpose. Further detail: `hang_guard` arms `setitimer` once and raises `TimeoutError` (a subclass of `OSError`) from the signal handler in whatever frame is running. The product and helpers catch `TimeoutError`/`OSError` exactly where a hung test is likely executing.
- Scenario: a test hangs while the interpreter is inside one of those `try` blocks, or while the loop runs a callback, when SIGALRM arrives. Further detail: the alarm fires while the main thread is inside `_tcp_client`, `_forward_udp`, `_TcpUpstream.__call__` or such a helper `try`.
- Consequence: the exception is swallowed as an ordinary network failure, the timer does not fire again, and the hung test stalls the run, or fails with a message naming the wrong cause. The guard's own test proves only a bare `while True` loop. Further detail: the exception is swallowed or turned into another message, the timer is spent, and a test that really hangs stalls the worker with no limit (no other timeout exists in the `dev` environment). The guard's own test proves it only for a spin outside any event loop. A dedicated `BaseException` subclass, or re-arming, would close it.

## M135. The root-only tests are gated on `os.geteuid() == 0` alone
- Where: `tests/dns_proxy/test_privilege_drop.py:34-36`, `:206-266`
- What is wrong: uid 0 without the capability to change identity is not excluded; the tests also need `/proc/PID/status`, the user `nobody`, and an interpreter that user can execute.
- Scenario: a rootless container or a user namespace where `setgroups` is denied.
- Consequence: the proxy exits 1 at the drop and both real-process tests fail with "the proxy never listened": a failure that is not a defect.

## M136. The real privilege-drop tests skip when not root, so CI does not exercise the drop
- Where: `tests/dns_proxy/test_privilege_drop.py:34-36`, `:206`, `:254`; `tests/skip-allowlist.txt:80-81`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:149-157`; `tests/dns_proxy/test_privilege_drop.py:34-36`, `:206`, `:254`; `tests/skip-allowlist.txt:79-81`
- What is wrong: the real-process tests carry `skipif(os.geteuid() != 0)`; the suite's convention elsewhere is "must fail, not skip". What remains in CI is the call-order test with `os.setgroups/setgid/setuid` replaced by recorders and the user `root`. Further detail: the tests that perform a real `setgroups/setgid/setuid` in a real process and check file ownership are `skipif(os.geteuid() != 0)`; no CI job runs the suite as root. Rule: testing.md L68 "Never read a skip as coverage".
- Scenario: CI (`runs-on: ubuntu-latest`, no sudo around pytest) and ordinary developer runs. Further detail: CI as an unprivileged user.
- Consequence: nothing proves the serving process has the target uid, gid and no supplementary groups, or that files `init_standard()` creates belong to that user; a drop that leaves a group, or a boot that creates root-owned files in `/var/unbound`, ships green. The PR body's evidence does not say which run executed them. Further detail: the claim "binds, then drops root to `unbound`, then boots the module ... every file it creates belongs to NAME" rests on the test that replaces all three calls with recorders; a regression in the real drop (wrong order, a file created before the drop) passes CI.

## M137. The Docker image build can run inside a test body, under the 60 s per-test alarm
- Where: `tests/dns_proxy/test_unbound_clause_shape.py:79-105`; `tests/dns_proxy/hang_guard.py:4-5`, `:18-31`; `tests/dns_proxy/test_integration_unbound.py:177-180`
- What is wrong: `_unbound()` is a context manager called from the two clause-shape tests, not a module-scoped fixture. `hang_guard` says the alarm does not cover module-scoped fixtures because "the Docker image build takes minutes". `_docker(... timeout=BUILD_TIMEOUT)` allows 900 s; the alarm allows 60 s and interrupts `subprocess.run`.
- Scenario: `test_unbound_clause_shape.py` run on a cold runner or alone, without the image `pfb-dns-frontend-unbound:trixie-py`.
- Consequence: `TimeoutError: test exceeded 60 s: hung?` whenever the build takes longer than 60 s; the verdict depends on cache state and network speed. Under `-n auto` several workers see the image missing and each starts its own build.

## M138. The `[root]` parametrization of the real-drop tests passes for a proxy that never drops
- Where: `tests/dns_proxy/test_privilege_drop.py:206-251`, `:254-266`
- What is wrong: it asserts uid/gid 0 and files owned by 0.
- Scenario: a regression that removes the drop.
- Consequence: the `[root]` cases pass; only `[nobody]` can see it, and none run in CI.

## M139. `hang_guard` replaces the process-wide `SIGALRM` handler and timer and does not restore the previous timer
- Where: `tests/dns_proxy/hang_guard.py:25-31`
- What is wrong: on exit it sets `ITIMER_REAL` to 0 instead of restoring what was armed.
- Scenario: an environment with `pytest-timeout` (the `smoke` group, signal method); the file says `-p hang_guard` loads it "anywhere else".
- Consequence: after the first guarded test the outer plugin's timer is cancelled for the rest of that test (teardown included). Nothing in the unit run arms one today.

## M140. `_interpreter_for` falls back to the host's system Python for the dropped user
- Where: `tests/dns_proxy/test_privilege_drop.py:161-177`
- What is wrong: from `sys.executable` to `shutil.which("python3")` and `/usr/bin/python3`; the project pins Python 3.11 through uv, typically under the invoking user's home, which `nobody` cannot reach.
- Scenario: root run on a host whose uv interpreter sits under `/root`.
- Consequence: the `[nobody]` cases run the proxy under whatever system Python the host has; the verdict depends on the host.

## M141. Probe-then-close "free port" helpers hand out ports used later, under `-n auto` and `--network host`
- Where: `tests/dns_proxy/dot_helpers.py:23-26`; `tests/dns_proxy/test_integration_unbound.py:149-152`, `:183`, `:360`, `:419`; `tests/dns_proxy/test_dot.py:222`, `:247`; `tests/dns_proxy/test_privilege_drop.py:59`, `:213`, `:260`; `tests/dns_proxy/test_no_module.py:311`; `tests/dns_proxy/dot_helpers.py:23-26`; `tests/dns_proxy/test_integration_unbound.py:149-154`; `tests/dns_proxy/frontend_helpers.py:192-194`; `tests/dns_proxy/test_listen_errors.py:37-41`, `:144-149`; `tests/dns_proxy/test_dot.py:222`; `tests/dns_proxy/test_no_module.py:311`; `tests/dns_proxy/test_privilege_drop.py:59`, `:213`, `:260`
- What is wrong: the port is used later by another process (Docker starts Unbound seconds later on the host network); the probe is TCP only while Unbound binds UDP too. Further detail: (a) `free_port()`/`_free_port()` close the probe socket and return the number, later bound by the proxy or by Unbound in a host-network container; (b) `free_port()` as a "dead upstream" probes TCP only, the proxy then sends UDP there; (c) `FakeProxyUpstream` takes a TCP port and binds UDP on the same number unchecked; (d) `busy_port` occupies TCP on 127.0.0.2 and assumes the number free for TCP and UDP on 127.0.0.1. CI runs `pytest -n auto`.
- Scenario: another worker or the container takes the port between probe and use. Further detail: another xdist worker or process takes or holds the port in between.
- Consequence: Unbound cannot bind and every test of the module errors; the DoT listener is skipped and `[plain, dot] = await ...` fails to unpack; a "dead upstream" port gains a listener, so the proxy's datagrams land in another test's `FakeProxyUpstream` and both tests give wrong verdicts. Further detail: rare failures that are not defects: unpack error or `ListenError`, an answer from another worker's fake upstream instead of SERVFAIL plus a stray header in that test, `OSError` in `__aenter__` with the TCP server left open, an extra "cannot listen" line.

## M142. Shared Docker resources under `-n auto`
- Where: `tests/dns_proxy/test_integration_unbound.py:140-180`, also used by `tests/dns_proxy/test_unbound_clause_shape.py`
- What is wrong: one fixed image tag is built and `--network host` containers are started without serialisation across xdist workers.
- Scenario: two workers build the image or start containers at once.
- Consequence: build races, or two containers contending for host loopback ports.

## M143. "Port 0" picks a free TCP port, then binds UDP on the same number, which nothing reserves
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:213-219` as used by `tests/dns_proxy/frontend_helpers.py:45-67`, `:190-196`; `tests/dns_proxy/test_privilege_drop.py:153-155`
- What is wrong: TCP and UDP port spaces are independent; xdist workers open many ephemeral loopback UDP sockets. `FakeProxyUpstream.__aenter__` also leaves its TCP server open when the UDP bind fails.
- Scenario: a worker binds TCP port P while another holds UDP P on 127.0.0.1 or the wildcard.
- Consequence: `Address already in use` in a fixture of an unrelated test, or `cannot listen` + `no address could be bound`, which exact-stderr tests report as a wrong message.

## M144. The `busy_port` fixture assumes a port busy on 127.0.0.2 is free on 127.0.0.1 for TCP and UDP
- Where: `tests/dns_proxy/test_listen_errors.py:36-41`, `:110`, `:127`, `:202`, `:216`
- What is wrong: nothing reserves the number on 127.0.0.1.
- Scenario: another worker or loopback user holds TCP or UDP P on 127.0.0.1 or the wildcard. Twice in about forty mutation runs an unrelated test in the file failed and passed on rerun; not reproduced on unmodified code.
- Consequence: `bound == [("127.0.0.1", busy_port)]` fails, or two skip lines instead of one: a failure that is not a defect.

## M145. The default `pytest` run now needs a Docker daemon, a network image build and the `openssl` CLI
- Where: `tests/dns_proxy/test_integration_unbound.py:43-49`, `:140-146`, `:173-203`; `tests/dns_proxy/test_unbound_clause_shape.py:82-104`; `tests/dns_proxy/dot_helpers.py:35`; `pyproject.toml` (`-n auto`); `.github/workflows/test.yml` (`timeout-minutes: 20`); `tests/dns_proxy/test_integration_unbound.py:43-48`, `:140-180`; `tests/dns_proxy/test_unbound_clause_shape.py:80-90`; `tests/dns_proxy/dot_helpers.py:34-35`; CONTRIBUTING Toolchain table L41-48; testing.md L48
- What is wrong: the integration tests sit in the default `testpaths` and fail (by design, not skip) without Docker. Module-scoped fixtures are per xdist worker, so each worker runs check-then-build (concurrent identical builds, each up to `BUILD_TIMEOUT = 900` s) and starts up to two host-network containers. Project policy says tools run on the host with no container; no toolchain doc lists Docker or `openssl`. Further detail: the tests `pytest.fail` (not skip) when Docker or `openssl` is absent; the rule says "Tools run directly on the host — no container" and the toolchain table names neither.
- Scenario: a seat or runner without Docker or network, a registry rate limit, a mirror outage, cold builds on a small runner. Further detail: a contributor follows CONTRIBUTING, installs the listed tools, runs `uv run pytest`.
- Consequence: about 60 tests error for a reason outside the change; the 20 min job budget can be exhausted by image builds alone. Further detail: hard failures in tests unrelated to their change; offline or sandboxed runs cannot pass.

## M146. The Unbound under test is an unpinned image under a fixed local tag
- Where: `tests/dns_proxy/test_integration_unbound.py:43-49`, `:177-180`; `tests/dns_proxy/test_unbound_clause_shape.py:85-88`; `tests/dns_proxy/test_integration_unbound.py:43-49`, `:177-180`, `:190`, `:504`; `tests/dns_proxy/test_unbound_clause_shape.py:85-88`; PR body
- What is wrong: `debian:trixie-slim` + `apt-get install unbound python3-unbound`, built only when the tag is absent; no version assertion. Expectations are pinned to one version ("Unbound 1.26.1", `SIGNATURES`, `retried`, the exact socket set). Further detail: built from `debian:trixie-slim` with an unpinned `apt-get install unbound python3-unbound` (Python 3.13), cached for ever under a fixed local tag, run with `--network host`. The comment says signatures were "observed inside the same Unbound 1.26.1" (trixie ships 1.22.x, from memory); the PR's live smoke used 1.24.2. Nothing checks which version the image holds. The file's docstring calls these tests "the evidence" that Unbound accepts the header and applies ACL and logging to the real client.
- Scenario: CI builds a fresh image each run; a developer host keeps the first image it built even after `DOCKERFILE` changes. Further detail: Debian updates its package or the base tag moves; pfSense's Unbound differs in a detail the proxy relies on (pythonmod attribute, PROXYv2 handling, REFUSED shape); Docker Hub or the mirror is slow or down.
- Consequence: the verdict differs between hosts and days for the same commit: a Debian point update turns CI red with no diff, a stale local image keeps its old verdict. Further detail: a real incompatibility on the appliance passes CI; CI starts failing with no change in the repository; a developer machine keeps the Unbound of its first build while CI gets the current one; unreviewed code runs with access to the host network namespace.

## M147. Unpinned: the per-query upstream UDP socket is closed
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:628-629`; `tests/dns_proxy/test_hostile.py:179`
- What is wrong: replacing `transport.close()` with `pass` SURVIVED. No test counts descriptors or sockets.
- Scenario: not stated
- Consequence: one descriptor leaks per forwarded UDP query until everything is SERVFAIL.

## M148. Unpinned: the DoT port serves TLS only
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:733`; `tests/dns_proxy/test_listen_errors.py:152`; `tests/dns_proxy/test_privilege_drop.py:106`
- What is wrong: `bind_all(listen, dot.port, udp=True)` SURVIVED. The tests assert `len(bound) == 3` and record `("bind", host)` without the `udp` argument.
- Scenario: not stated
- Consequence: plain-text DNS answered over UDP on port 853 on every listen address.

## M149. Tests bind `127.0.0.2` and expect `EADDRINUSE`, which holds only on Linux
- Where: `tests/dns_proxy/test_listen_errors.py:101`, `:134`, `:153`; `tests/dns_proxy/test_listen_errors.py:40,101,144`; `tests/dns_proxy/test_privilege_drop.py:196-203,249`; `tests/dns_proxy/test_integration_unbound.py:185`; `tests/dns_proxy/test_unbound_clause_shape.py:46-47`; many `source="127.0.0.5"`
- What is wrong: all of 127/8 is local only on Linux; on FreeBSD and macOS `127.0.0.2` is not configured and bind gives `EADDRNOTAVAIL`. Further detail: binding any `127.0.0.x` without configuring it, `/proc/<pid>/status`, `/proc/net/tcp` with host-order hex for little-endian, `docker run --network host`, and `Groups: []` after `setgroups([])` (on FreeBSD before 15 `setgroups(0)` keeps the effective gid).
- Scenario: running the file on FreeBSD or macOS (the brief says tests run on Linux and CI). Further detail: running the directory on FreeBSD (the shipping platform) or macOS.
- Consequence: those tests fail for a reason unrelated to the code. Further detail: the tests fail there for reasons unrelated to the product; FreeBSD socket, credential and AF_UNIX semantics are untested, and the two real-drop tests are skipped in CI as well.

## M150. The hang guard does not meet the project's watchdog contract
- Where: `tests/dns_proxy/hang_guard.py:19-31`; `tests/dns_proxy/hang_guard.py:23`; `tests/dns_proxy/frontend_helpers.py:255,264-269,289,313,342`; `tests/dns_proxy/test_integration_unbound.py:131`; `tests/dns_proxy/test_privilege_drop.py:100,215,226`; `tests/dns_proxy/test_frontend_e2e.py:495`; `tests/dns_proxy/test_connection_limits.py:102,121`
- What is wrong: `.agents/policy/testing.md` requires an outer watchdog to interrupt and reap owned work and report `STUCK/ENVIRONMENT` distinctly. `hang_guard` raises `TimeoutError("test exceeded N s: hung?")` with no marker and reaps nothing (child proxies, Docker containers, threads); the many `asyncio.wait_for(..., WATCHDOG)` calls fail as a bare `TimeoutError`. Further detail: rule testing.md L42: an outer watchdog "must interrupt and reap owned work, including on failure, and report `STUCK/ENVIRONMENT` distinctly". Bare `asyncio.wait_for(..., WATCHDOG)` and `LogTail.wait_for` raise a plain `TimeoutError`/`AssertionError`; other helpers in the directory do say `STUCK:`. `hang_guard` raises in the test, does not kill child processes or containers, and does not cover module-scoped fixtures.
- Scenario: a stuck run. Further detail: a child proxy or container never becomes ready.
- Consequence: it is reported like an ordinary failure; a hang cannot be told from a wrong answer. Further detail: a raw `TimeoutError` or "the proxy never listened" reads as a product regression.

## M151. Test containers are removed only by the fixture's `finally`
- Where: `tests/dns_proxy/test_integration_unbound.py:189-203`; `tests/dns_proxy/test_unbound_clause_shape.py:81-105`
- What is wrong: between a successful `docker run -d` and the `try`, `LogTail(name)` can raise; a killed worker leaves `--rm -d` containers running (host network, bound port); `subprocess.TimeoutExpired` from `docker run` skips `authoritative.close()`. No name-prefix sweep at start.
- Scenario: Docker hiccup, interrupted run (CI timeout, xdist crash, SIGKILL).
- Consequence: running Unbound containers, a `docker logs -f` child, a thread and sockets accumulate on a shared host.

## M152. Test gap: release of a UDP in-flight slot is not pinned
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:585-586`; `tests/dns_proxy/test_hostile.py:146`; `tests/dns_proxy/test_no_module.py:200`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:585-588`; `tests/dns_proxy/test_hostile.py:146`; `tests/dns_proxy/test_no_module.py:200`, `:220`
- What is wrong: a mutation removing `udp_inflight -= 1` survived. Both cap tests send one burst and stop; no test sends a query after earlier ones finished with a small cap. Further detail: replacing `self.frontend.udp_inflight -= 1` with `pass` SURVIVED. Both cap tests send one burst and stop; none sends a query after the burst drained.
- Scenario: a regression that leaks slots.
- Consequence: after 512 UDP queries the proxy drops every UDP query for good with one log line; LAN DNS is down until restart; the suite stays green. Further detail: after 512 UDP queries in total the proxy drops every UDP query for good.

## M153. Test gap: the timeout on the TCP hop to Unbound is not pinned
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:647-654`; `tests/dns_proxy/frontend_helpers.py:231`; `tests/dns_proxy/test_frontend_e2e.py:456`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:647-658`; `tests/dns_proxy/frontend_helpers.py:231`; `tests/dns_proxy/test_frontend_e2e.py:456`; `tests/dns_proxy/test_hostile.py:179`, `:279`, `:374-395`
- What is wrong: mutations removing the timeout on the two reads and on connect survived. No test has an Unbound that accepts TCP and does not answer; "silence is a SERVFAIL" is proven for UDP alone. Further detail: the timeouts on the upstream TCP connect and reads, and "a fresh connection gets no second try". Mutations (a) read without `wait_for`, (b) connect without `wait_for`, (c) remove `if not reused: return None` all SURVIVED. Silence, a wrong-id reply and descriptor exhaustion are pinned for the UDP forwarder only; `FakeProxyUpstream(silent=True)` is silent on UDP only.
- Scenario: a regression removing those timeouts; Unbound stalls. Further detail: a TCP/DoT client, Unbound silent or connect fails.
- Consequence: each TCP and DoT client waits forever and holds one of the 128 slots, so the TCP side fills and stops accepting. Further detail: such a client could wait for ever holding one of the 128 slots, or a dead Unbound could cost each TCP query two timeouts, with a green suite; M26, M29, M117 are not caught by any test.

## M154. Test gap: no test binds, serves or queries an IPv6 listener
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:210`, `:526-530`, `:578`; `tests/dns_proxy/test_frontend_e2e.py:395`; `tests/dns_proxy/test_listen_errors.py:101-104`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:3554`, `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4037`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:210`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:526-530`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:578`; `tests/dns_proxy/*`; `tests/dns_proxy/test_integration_unbound.py:83` (`do-ip6: no`)
- What is wrong: a mutation forcing `family = AF_INET` survived. `::1` appears only in argument parsing and pure-function tests of `proxy_endpoints` and `proxyv2.header`. Unpinned with it: 4-tuple socket addresses sliced with `[:2]`, the INET6 PROXYv2 header on a real socket, scope ids from a real link-local peer. Production always passes `--listen ::1` plus every global IPv6 address. Further detail: the `AF_INET6` branch of `bind()`, a UDP `addr` 4-tuple (`addr[:2]`/`peer[:2]`), `--listen ::1` (the usage line's own example), and an IPv6 client's PROXYv2 header against a real Unbound (an INET6 header on an IPv4 transport, since Unbound is reached at 127.0.0.1 only). Mutation `family = socket.AF_INET` SURVIVED.
- Scenario: a defect in v6 binding or serving. Further detail: the launcher passes every configured IPv6 address (`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3984-3986`).
- Consequence: every IPv6 `--listen` address is skipped with "cannot listen" (or exit 1 when only IPv6 is given) and IPv6 clients lose DNS, with the suite green. Further detail: every IPv6 `--listen` address could be logged "cannot listen" and skipped, or Unbound could refuse the mixed-family header, with a green suite.

## M155. The UDP in-flight cap test is coordinated by real time
- Where: `tests/dns_proxy/test_hostile.py:146-177`; `tests/dns_proxy/test_hostile.py:146-176` (`:165-167`)
- What is wrong: a real `timeout=0.3` must outlast delivery of all ten datagrams; the loop to four replies polls every 10 ms with no bound of its own (only the 60 s alarm); a fixed `asyncio.sleep(0.3)` then asserts six replies did not arrive. The project rule forbids fixed sleeps as coordination and absence assertions without a drain barrier. `tests/dns_proxy/test_no_module.py:201-222` does the same job with a barrier. Further detail: `while len(collector.replies) < 4: await asyncio.sleep(0.01)` has no deadline of its own; then `await asyncio.sleep(0.3)  # the dropped six must not trickle in late`. asyncio reads one datagram per readiness event, so ten queries are taken over ten loop iterations while the first four hold their slots for only 0.3 s. Rules: testing.md L42; lang-python.md L18-22.
- Scenario: event-loop stalls of more than 0.3 s on a loaded runner. Further detail: (a) fewer than four replies ever arrive: ends only at the 60 s alarm; (b) a dropped reply arrives after 0.3 s on a slow runner; (c) a slot frees before the last datagrams are read, more than four are forwarded.
- Consequence: the first query times out and frees a slot early, so the forwarded/answered counts or the one-warning count fail without a defect; in the other direction the sleep cannot prove absence; on regression the loop hangs until the alarm. Further detail: (a) a slow, unlabelled failure; (b) the test passes although the limit leaked; (c) `(forwarded, answered) == (4, 4)` fails without a defect.

## M156. The nested pytest in the hang-guard test inherits the outer environment
- Where: `tests/dns_proxy/test_hostile.py:243-256`
- What is wrong: `PYTEST_ADDOPTS` is inherited and config discovery walks up from `tmp_path`; `-o addopts=` clears only the ini value; the subprocess has a 30 s timeout.
- Scenario: outer run started with `PYTEST_ADDOPTS` (extra plugins, `-n`), a basetemp inside a tree with its own pytest config, or a loaded runner.
- Consequence: return code or searched text differs, or `TimeoutExpired`: failures that are not defects.

## M157. Tests assert a 50 ms wall-clock ceiling
- Where: `tests/dns_proxy/test_hostile.py:38`, `:79-81`, `:90-93`, `:113`; `tests/dns_proxy/test_hostile.py:38` (`SLOW = 0.05`), `:76-83`, `:89-93`, `:106-113`
- What is wrong: `SLOW = 0.05`; `assert time.perf_counter() - started < SLOW`. `.agents/policy/testing.md` forbids elapsed-wall-clock ceilings as assertions. The process also runs the booted module's polling daemon threads. Further detail: `test_a_chain_of_200_compression_pointers_is_rejected_in_milliseconds` and three cases of `test_a_query_without_exactly_one_question_...` measure `time.perf_counter()` around one parse/`resolve()` and assert `< SLOW`. Rule: testing.md L42 "duration never an assertion". The bound is two orders of magnitude below what the comment says the unfixed code costs.
- Scenario: a loaded CI runner or `-n auto` worker is descheduled for 50 ms during `dnswire.parse()` or `frontend.resolve()`. Further detail: `-n auto` on a shared runner, run twice (coverage adds tracing overhead); a 50 ms scheduling pause or GC.
- Consequence: a failure with no product defect; three bomb cases and the 200-pointer case share the ceiling. Further detail: intermittent failure unrelated to the code; conversely a moderately slow regression passes on a fast machine.

## M158. `monkeypatch.setitem(shim.callbacks, ...)` is undone after the `booted` fixture's teardown
- Where: `tests/dns_proxy/test_frontend_e2e.py:119`, `:323-324`; victim `tests/dns_proxy/test_upstream_observer.py:99`; `tests/dns_proxy/test_frontend_e2e.py:113-119`, `:323-324`; `tests/dns_proxy/conftest.py:38-50`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:481`; `tests/dns_proxy/test_upstream_observer.py:99`
- What is wrong: `booted`'s `finally` (`shutdown()`, `uninstall()`, `callbacks.clear()`) runs first; monkeypatch's undo then writes the saved originals back, leaving `shim.callbacks` holding `reply`/`reply_servfail` bound to a shut-down module. Only `test_unbound_shim.py` has an autouse clear. Further detail: the tests call `monkeypatch.setitem(shim.callbacks, ...)`. `booted` depends on `monkeypatch`, so `booted` is torn down first (`uninstall()` clears `shim.callbacks`); then `monkeypatch` writes the saved original callbacks back into the empty dict.
- Scenario: the same xdist worker runs one of those two tests and then `test_the_observer_registers_the_upstream_response_callback_and_nothing_else` (`assert shim.callbacks == {}`) with no boot in between. Further detail: `test_upstream_observer.py:99` (asserts `shim.callbacks == {}`, no cleaning fixture) is the next test on that xdist worker.
- Consequence: an order-dependent failure that is not a defect. Further detail: an occasional order-dependent failure that is not a defect.

## M159. Test-harness faults with no wrong verdict named
- Where: `tests/dns_proxy/test_connection_limits.py:221-242`; `tests/dns_proxy/frontend_helpers.py:100-126`, `:345`; `tests/dns_proxy/dot_helpers.py:38-45`; `tests/dns_proxy/test_unbound_clause_shape.py:70`, `:94`; `tests/dns_proxy/test_listen_errors.py:30`, `:100`, `:205-212`, `:221-230`; `tests/dns_proxy/test_no_module.py:102`; `tests/dns_proxy/test_privilege_drop.py:127`, `:140`, `:155`; `tests/dns_proxy/test_dot.py:265-287`; `tests/dns_proxy/test_hostile.py:186-201`; `tests/dns_proxy/conftest.py:17`
- What is wrong: no `try/finally`, so on failure `frontend.stop()` never runs (`test_connection_limits.py:221-242`). `assert child.wait(...) == 0` and a raising body never show the child's stderr (`frontend_helpers.py:345`). An `openssl` failure shows the command line, not OpenSSL's message (LibreSSL has no `-addext`). `_docker("exec", ...)` return code unchecked: a dead container reads as "loopback sockets: []". Exact equality on all of stderr fails on any extra line (`-X dev`, `PYTHONWARNINGS`, `PYTHONASYNCIODEBUG`). `203.0.113.9` is "not on this box" only while `net.ipv4.ip_nonlocal_bind` is 0; `127.0.0.2/5/6/7/9` as sources need Linux's whole-/8 loopback. `127.0.0.1:9` as "nothing listens" is assumed, though no test needs the refusal today. "TLSv1.2"/"TLSv1.3" depend on the host's OpenSSL `MinProtocol`. `--sysctl net.ipv6.conf.all.disable_ipv6=0` fails on hosts booted with IPv6 off; `-v ...:/conf:ro` of a 0700 tmp dir fails with userns-remap or SELinux. The EMFILE stand-in keys on `kwargs.get("remote_addr") == ("127.0.0.1", 9)`. `FakeUnbound` answers any absent name/type with NXDOMAIN and never returns an OPT or SOA. `sys.path.insert(0, PROTO_DIR)` and helper modules stay in the worker for the session.
- Scenario: host or environment differs from the CI shape, or a test fails for another reason.
- Consequence: failures that are not defects, or a failing test that does not say why.

## M160. `FakeAuthoritative.delay` is a fixed-time wait used to make two queries overlap
- Where: `tests/dns_proxy/frontend_helpers.py:131-160`; `tests/dns_proxy/test_integration_unbound.py:218-227`; `tests/dns_proxy/test_integration_unbound.py:218-227`, `:448-481`; `tests/dns_proxy/frontend_helpers.py:275-317`
- What is wrong: `threading.Timer`, `AUTHORITATIVE_DELAY = 0.3`. Further detail: `AUTHORITATIVE_DELAY = 0.3` is described as "long enough that two queries sent together are both in flight". Nothing asserts both queries reached Unbound before the first reply; the TCP variant runs one round. Rules: testing.md L42 "fixed sleeps as coordination"; lang-python.md L18-22.
- Scenario: on a slow runner the second query arrives after the first reply left. Further detail: the second query reaches the container more than 0.3 s after the first (Docker start-up, loaded host).
- Consequence: the concurrency case passes or fails for timing reasons. Further detail: the queries run serially, the named concurrency property is not exercised, and the test still passes.

## M161. A fixed `asyncio.sleep(0.1)` coordinates the upstream-close test
- Where: `tests/dns_proxy/test_hostile.py:292`; `tests/dns_proxy/test_hostile.py:292` (`await asyncio.sleep(0.1)  # let the upstream's close arrive`)
- What is wrong: `# let the upstream's close arrive`; the result depends on the FIN arriving within 100 ms, and if it arrives later the proxy still reconnects via the retry path, so the sleep is not what makes the test pass. Further detail: rules testing.md L42; lang-python.md L18-22.
- Scenario: slow runner. Further detail: the close takes longer than 100 ms on a loaded runner.
- Consequence: coordination by time, against the project rule; the test does not distinguish the two paths. Further detail: the test exercises the still-open-connection path instead of the one it names, passing or failing for the wrong reason.

## M162. Timeout semantics are tested with real clocks
- Where: `tests/dns_proxy/test_hostile.py:210`, `:363`, `:386-395`; `tests/dns_proxy/test_frontend_e2e.py:459`; `tests/dns_proxy/test_connection_limits.py:250-271` (`:253` `TCP_IDLE_TIMEOUT` 0.2), `:319` (`TLS_HANDSHAKE_TIMEOUT` 0.5), `:363`; `tests/dns_proxy/test_hostile.py:155`, `:210`, `:363`; `tests/dns_proxy/test_frontend_e2e.py:459` (`timeout=0.05`)
- What is wrong: `TCP_IDLE_TIMEOUT` patched to 0.2 s; `timeout=0.3`; `timeout=0.05`. The project rule asks for controlled clocks/events. Further detail: rule testing.md L42: "Test timeout semantics with controlled clocks/events". The product offers no injectable clock. `test_a_client_that_sends_nothing_holds_its_slot_only_until_the_idle_timeout[tcp|dot]` needs `_turned_away` to open a second connection while the silent client still holds the slot.
- Scenario: every run. Further detail: the process is stalled more than 0.2 s between the two connections (`-n auto`, coverage run).
- Consequence: each run pays real waits; the pattern is the one the rule names. Open: whether a shortened real timeout counts as a "controlled clock". Further detail: the second client is served instead of turned away: the TCP case fails on `over_cap == b""`, the DoT case on "a DoT client over the cap completed a TLS handshake". A failure that is not a defect.

## M163. Test gap: `--timeout` reaching the frontend, and its default of 5 s, are not pinned
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:678`, `:741`; `tests/dns_proxy/test_frontend_e2e.py:392`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:302`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:678`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:725`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:741`; `tests/dns_proxy/test_frontend_e2e.py:392`
- What is wrong: mutations (`args.timeout` not passed; default 500) survived. Tests through `serve()` or the real process use an upstream that answers or a closed port; `test_cli_defaults_match_the_documented_contract` omits `timeout`. Further detail: `Frontend(module, upstream)` without `args.timeout`; `default=9.0` (both defaults); `args.listen or ["0.0.0.0"]` all SURVIVED. Every `serve()`/`main()` test passes `--listen`; tests needing a short timeout build `Frontend` directly.
- Scenario: a regression in the wiring or default.
- Consequence: the operator's `--timeout` is ignored, or clients wait minutes for a SERVFAIL. Further detail: `--timeout` silently has no effect; a default listen of the wildcard would expose the proxy on every interface when started without `--listen`.

## M164. The only test against a real Unbound does not have the appliance's shape
- Where: `tests/dns_proxy/test_integration_unbound.py:70-96`
- What is wrong: Unbound runs with `chroot: ""`, `username: ""`, `directory: "/conf"`, IPv4 only, in Docker on Linux with whatever Unbound the image holds. The appliance runs it chrooted in `/var/unbound` as `unbound`, with `::1@5353` too.
- Scenario: n/a (test gap). `tests/smoke/test_smoke_dns_proxy.py` may cover some of it (not read).
- Consequence: no evidence for: the relative socket name resolving to the same directory inside and outside the chroot, the 0600 socket being writable by the Unbound user, PROXYv2 from an IPv6 client to the IPv4 upstream, FreeBSD's Unix-datagram limits.

## M165. A test helper creates a 0777 module directory without the sticky bit and a root-started proxy imports from it
- Where: `tests/dns_proxy/test_privilege_drop.py:180-193`, `:211-214`; `tests/dns_proxy/test_privilege_drop.py:180-193`
- What is wrong: `tempfile.mkdtemp` then `chmod(0o777)`, then `pfb_unbound.py` is copied in; for `[root]` a root process imports it. The directory also leaks when `Popen` raises (it is before the `try`). Further detail: mode 0777 under the temp dir.
- Scenario: on a shared host or CI runner, another local user replaces `pfb_unbound.py` between the copy and the import. Further detail: another local user on the test host writes a module-shadowing file there while the test runs.
- Consequence: that user's code runs as root (or as the dropped account), and its output decides the test. Further detail: code execution as the user the test drops to (and as root if the drop is ever skipped). Random directory name; short window.

## M166. The `running_proxy` watchdog `Timer(WATCHDOG, child.kill)` is cancelled only in `finally`, after the test body
- Where: `tests/dns_proxy/frontend_helpers.py:331-349`; `tests/dns_proxy/test_privilege_drop.py:215-244`; `tests/dns_proxy/test_dot.py:318-338`; `tests/dns_proxy/frontend_helpers.py:320-352`; `tests/dns_proxy/test_privilege_drop.py:211-244`
- What is wrong: the docstring says it guards only the wait for the listening line; there is no `watchdog.cancel()` once the port is found. Further detail: `threading.Timer(WATCHDOG, child.kill)` is armed at start and cancelled only on exit; when the body raises, the proxy's stderr is never shown. `_module_dir_for_any_user()` (mode 0777 in the system temp directory) is created before `Popen`, outside the `try` that removes it.
- Scenario: a loaded CI host: start-up plus the body plus shutdown take more than 10 s. Further detail: a body that takes more than 10 s; `Popen` raising.
- Consequence: a healthy proxy is SIGKILLed mid-test; `assert child.wait(...) == 0` fails with -9 or the client times out, and the output never says the test's own timer killed it. Further detail: a misleading failure (exit status -9 or a client timeout) on a slow machine; a world-writable directory left behind.

## M167. Test gap: the observer's non-blocking send is not pinned
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:51`; `tests/dns_proxy/test_upstream_observer.py:122`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:51`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:20`; `tests/dns_proxy/test_upstream_observer.py:122`
- What is wrong: a mutation leaving the socket blocking survived. The test covers a missing and a stale socket file (both fail at once on a blocking socket too), not a proxy that is bound and not reading. Further detail: removing `_sock.setblocking(False)` SURVIVED. Tests cover "no socket" and "stale socket", which fail at once in blocking mode too; none has a bound receiver that does not read.
- Scenario: a regression; the proxy is stopped, stuck or slower than upstream traffic and its receive queue fills.
- Consequence: Unbound's worker blocks in `sendto` for every upstream response, so the Resolver stops answering every client. Further detail: when the proxy stops reading and the queue fills, Unbound's worker blocks in `sendto` on each upstream response; resolution stalls for all clients.

## M168. The module being told the real client address on the socket paths is pinned only by the Docker tests; the unit assertion is vacuous
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:543`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:582`; `tests/dns_proxy/test_integration_unbound.py:312`, `:481`; `tests/dns_proxy/test_frontend_e2e.py:173`
- What is wrong: `resolve(data, dst[0], ...)` and `resolve(wire, dst[0], ...)` both SURVIVED in the 12 Docker-free files (Docker file not run with the mutation). `assert "127.0.0.1" not in row` cannot fail: `resolve()` is handed the client as an argument there and never sees the proxy's address.
- Scenario: not stated
- Consequence: Group Policy bypass, per-client logging and `python_control`'s localhost check run against the listening address.

## M169. Test gap: the UDP overload warning re-arm is not pinned; DoT and SIGINT twins of TCP tests are missing
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:567-571`, `:587-588`; `tests/dns_proxy/test_connection_limits.py:221`, `:250`; `tests/dns_proxy/test_hostile.py:146`, `:209`; `tests/dns_proxy/test_no_module.py:310`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:587-588`; `tests/dns_proxy/test_connection_limits.py:221`
- What is wrong: a mutation that never resets `udp_overloaded` survived; the TCP twin has a test, UDP has none. "A client that stops reading loses its connection" and the idle timeout are pinned for plain TCP, not DoT. SIGTERM shutdown is pinned, SIGINT is not. Further detail: replacing `udp_overloaded = False` with `pass` SURVIVED. TCP has a re-arm test; UDP has none.
- Scenario: a regression in the UDP re-arm or in DoT write back-pressure.
- Consequence: only the first flood in the process lifetime is logged and the suite stays green. Further detail: only the first UDP flood in the life of the process is logged.

## M170. Test gap: the default caps 512 (UDP) and 128 (TCP/DoT) are not pinned
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:89-90`, `:303-304`, `:741`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:89-90`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:95-97`; `tests/dns_proxy/test_connection_limits.py:245`, `:356`
- What is wrong: mutations `MAX_UDP_INFLIGHT = 5` and `MAX_TCP_CLIENTS = 1` survived. Every cap test passes its own small cap; `serve()` never passes one. The two timeouts have value tests; the caps do not. Further detail: `MAX_UDP_INFLIGHT = 5` and `MAX_TCP_CLIENTS = 12` both SURVIVED; every cap test passes its own small cap. The suite pins the two timeouts "because nothing else pins this value" but not these. Same for `MAX_REPORT_OPTIONS`, `MAX_REPORT_OPTION_HEX`, `MAX_REPORT_QNAME`.
- Scenario: a changed default ships.
- Consequence: the second concurrent TCP or DoT client is closed at accept, or UDP drops under ordinary load. Further detail: a wrong default ships.

## M171. Test gap: header bits and EDNS of proxy-built replies are not pinned
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:245-260`; `tests/dns_proxy/test_frontend_e2e.py:95`, `:101`, `:208`, `:227`; `tests/dns_proxy/test_hostile.py:106`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:250-260`; `tests/dns_proxy/test_hostile.py:112`; `tests/dns_proxy/test_frontend_e2e.py:101`, `:211`, `:233`; `tests/dns_proxy/test_unbound_shim.py:262`
- What is wrong: mutations survived: `_error` without RA and without the CD copy, `_error` never echoing an OPT, `_answer` without AA and without the CD copy. Error-reply tests assert id, rcode, QR and RD only; the one EDNS assertion checks an OPT is present, not its DO bit or size; no test query sets CD. Further detail: dropping RA from `_error`; dropping `additional=_edns_for(query)` from `_error`; dropping CD from `_answer`; dropping the AA term from `_answer` all SURVIVED. Error tests assert QR, RD and rcode only; no query in the suite sets CD; AA is asserted on the shim object, never on bytes sent.
- Scenario: a regression in those bits.
- Consequence: SERVFAIL and FORMERR go out with RA clear and no OPT to an EDNS client (some stubs retry or downgrade), CD not copied back, AA lost from a block answer. Further detail: errors without RA, an EDNS client gets an error with no OPT (RFC 6891), a validating client loses CD, an authoritative block answer loses AA.

## M172. Test gap: the observer's warn-once latch is not pinned
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:95-98`; `tests/dns_proxy/test_upstream_observer.py:134`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:93-98`; `tests/dns_proxy/test_upstream_observer.py:122`, `:134`
- What is wrong: a mutation never setting `_warned` survived; the test makes one failing call and asserts one warning. Further detail: (a) `if True:` instead of `if not _warned` SURVIVED (the test calls the callback once); (b) deleting `except OSError: pass` SURVIVED (the generic `except Exception` still returns True, so the test passes for another reason than it names).
- Scenario: a regression; a response the observer cannot describe.
- Consequence: one Unbound log line per upstream response, at query rate. Further detail: (a) one warning per upstream response floods Unbound's log; (b) a proxy that is merely down uses up the once-only flag, so a real fault is never reported.

## M173. `FakeProxyUpstream(silent=True)` silences only UDP; its TCP handler always answers
- Where: `tests/dns_proxy/frontend_helpers.py:204-217`, `:231-232`
- What is wrong: `silent` is honoured only by the UDP side.
- Scenario: a test that wants a silent upstream and queries over TCP or DoT.
- Consequence: that test would pass or fail for the wrong reason.

## M174. Unpinned: failures are logged (module-exception traceback, dead query task)
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:378`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:468`; `tests/dns_proxy/test_frontend_e2e.py:255`
- What is wrong: removing each `log_err` SURVIVED. The test asserts the rcode only; no test greps for "query task failed".
- Scenario: not stated
- Consequence: SERVFAIL or no answer with nothing in the log.

## M175. Test gap: closing the per-client Unbound connection when the client goes is not pinned
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:549-551`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:549-550`
- What is wrong: a mutation removing `upstream.close()` survived; tests count upstream connections opened, never those still open. Further detail: removing `upstream.close()` SURVIVED. `FakeProxyUpstream` records headers only; no test asserts the upstream sees EOF after the client leaves.
- Scenario: a regression there.
- Consequence: one leaked descriptor and one held Unbound TCP slot per client connection that ever forwarded a query. Further detail: connections to Unbound pile up until Unbound reaches its incoming TCP limit.

## M176. Test gap: NXDOMAIN staying in the reply flags rather than `return_rcode` is unpinned outside Docker
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:366-370`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:368` (`base_rcode`)
- What is wrong: a mutation treating NXDOMAIN like SERVFAIL/REFUSED survived. No non-Docker test forwards a nonexistent name with the module booted and looks at what the module logged or returned. Further detail: `base_rcode = reply.rcode` SURVIVED (the opposite break is caught by the REFUSED test). No Docker-free test sends a non-existent name through the module path; the Docker test asserts only the relayed bytes.
- Scenario: a regression there.
- Consequence: the module's MODDONE pass and reply callback see rcode 3 as an error rcode, so reply logging and counters for nonexistent names differ from Unbound-hosted mode. Further detail: the module's MODDONE pass and reply callback see `return_rcode = 3` for every natural NXDOMAIN.

## M177. Test gap: the observer's `reply_list is None` guard is not pinned
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:83-85`; `tests/dns_proxy/test_upstream_observer.py:222`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:85`; `tests/dns_proxy/test_upstream_observer.py:222`
- What is wrong: a mutation removing the guard survived; the proxy side is tested with `client=""`, the observer side is never given `reply_list = None`. Further detail: dropping `... if reply_list is not None else ""` SURVIVED. The proxy end is tested with `client=""`; the observer end never gets `reply_list = None`.
- Scenario: queries Unbound makes with no waiting client (prefetch, internal).
- Consequence: the report is lost and replaced by the once-only warning, so those upstream blocks are never logged. Further detail: upstream blocks seen on prefetch or other client-less fetches are not logged, and the one allowed warning is spent.

## M178. Unpinned: the idle timeout on the body of a TCP query
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:540`; `tests/dns_proxy/test_connection_limits.py:250`
- What is wrong: `wire = await reader.readexactly(size)` without `wait_for` SURVIVED. The test covers a client that sends nothing at all, handled by the first `readexactly(2)` timeout.
- Scenario: not stated
- Consequence: a client that sends the two length bytes and nothing more holds its slot for ever; 128 such connections shut out TCP and DoT.

## M179. Smaller unpinned behaviours with no user-visible defect named
- Where: see below
- What is wrong: not stated
- Scenario: not stated
- Consequence: not stated

## M180. `FakeAuthoritative`'s responder thread has no exception handling
- Where: `tests/dns_proxy/frontend_helpers.py:146-161`; `tests/dns_proxy/frontend_helpers.py:146-161`
- What is wrong: any datagram `FakeUnbound.answer` cannot handle (unparseable, no question) kills the daemon thread silently. Further detail: any exception in `self.unbound.answer(data)` ends the daemon thread; the fixture is module-scoped.
- Scenario: Unbound, or a stray datagram from a reused port, sends such a packet once. Further detail: a datagram that does not parse, a zone text `rr_from_text` rejects, a stray packet to its port.
- Consequence: every later test of the module (module-scoped fixture) fails at a 10 s watchdog with nothing naming the dead responder. Further detail: every later test of that module on that worker fails with SERVFAIL answers or "no log line containing ..."; the only trace is a pytest "unhandled thread exception" warning.

## M181. Smaller coverage gaps: AAAA baked fallback, MALFORMED cases, root-only drop tests
- Where: `tests/dns_proxy/test_safesearch.py:199-215`; `tests/dns_proxy/test_privilege_drop.py:34`; `tests/dns_proxy/test_upstream_observer.py:238-265`
- What is wrong: the baked fallback is tried for four failure kinds on A and one on AAAA; the real privilege-drop tests skip without root while Docker and openssl absence "must fail, not skip" (see M136); `MALFORMED` has no case for an empty `qname`, a missing single key, or a `qname` that is not an encodable name (the code does not check that one, M82).
- Scenario: CI not running as root; AAAA SafeSearch with a failing target.
- Consequence: the drop to `unbound` and AAAA fallbacks can regress with a green run.

## M182. Shutdown timing is only exercised on Linux, where the watchers wake at once
- Where: `tests/dns_proxy/frontend_helpers.py:344-345`; `tests/dns_proxy/test_privilege_drop.py:235-236`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:963-972`
- What is wrong: `running_proxy` requires exit 0 within 10 s of SIGTERM on Linux, where the watchers use `pfb_reload_stop.wait()`. The FreeBSD branch (`waiter.wait(2.0)` / kqueue) is the one that produces M23.
- Scenario: not stated
- Consequence: the FreeBSD shutdown path cannot fail a test.

## M183. Tests that boot the real module do not isolate `/var/log/pfblockerng`
- Where: `tests/dns_proxy/test_dot.py:308-342`; `tests/dns_proxy/test_privilege_drop.py:205-251`; `tests/dns_proxy/conftest.py:38-50`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:1611-1624`; `tests/dns_proxy/conftest.py:38-50`; `tests/dns_proxy/test_upstream_observer.py:376-388`; `tests/dns_proxy/test_listen_errors.py:50-62`; `tests/dns_proxy/test_no_module.py:231-246`; `tests/dns_proxy/test_dot.py:230-235`, `:300-347`; `tests/dns_proxy/test_frontend_e2e.py:479-485`; `tests/dns_proxy/test_privilege_drop.py:74-78`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:1599-1623`
- What is wrong: in-process, `init_standard()` still runs its "validate write access" loop, which renames `dnsbl.log`, `dns_reply.log`, `unified.log` there when not writable; child processes get the real `pfb_log` and `py_error.log`. Further detail: `pfb_log` is patched only after `boot()` returns. `init_standard()` opens `/var/log/pfblockerng/py_error.log`, renames `dnsbl.log`, `dns_reply.log`, `unified.log` there when not writable, and reads `/usr/local/share/GeoIP`. `test_an_encrypted_private_key_...` starts the real process with no patch at all.
- Scenario: the suite runs on a host that has that directory (a pfSense-like dev box). Further detail: a machine where `/var/log/pfblockerng` exists (a pfSense box, a developer machine that ran the package).
- Consequence: files outside the test's tree are written or renamed, and the verdict differs from CI, where the directory is absent. Further detail: a test run can rename or append to the live log files; module behaviour differs from CI.

## M184. Unix socket paths in tests are absolute under `tmp_path` and can exceed `sun_path`
- Where: `tests/dns_proxy/test_upstream_observer.py:328`, `:344`, `:362`; `tests/dns_proxy/test_integration_unbound.py:168-170`, `:237`; `tests/dns_proxy/test_upstream_observer.py:86-90`, `:107`, `:327-358`; `tests/dns_proxy/test_integration_unbound.py:168-170`, `:237`
- What is wrong: `sun_path` holds 107 bytes on Linux; `/tmp/pytest-of-<user>/pytest-N/popen-gwNN/<test name>0/observer.sock` is already about 90. Further detail: the path length is not bounded.
- Scenario: long `TMPDIR`, `--basetemp` or user name. Further detail: a long `TMPDIR` or `--basetemp` pushes the path past `sun_path` (108 bytes on Linux, 104 on FreeBSD/macOS).
- Consequence: `OSError: AF_UNIX path too long` in tests that are about something else. Further detail: `OSError: AF_UNIX path too long`: a failure that is not a defect. CI paths are about 80 bytes.

## M185. Test gap: a module whose `init_standard()` returns False stopping the start is not pinned
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:121-126`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:123-126`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:737-740`; `tests/dns_proxy/test_unbound_shim.py:346`
- What is wrong: a mutation ignoring the return value survived. No test makes `init_standard` fail or raise, so the `RuntimeError`, the `shim.uninstall()` and the stderr restore on that path are unexecuted. Further detail: removing the cleanup lines in `boot` (shim uninstalled, stderr restored) and in `serve` (bound sockets closed) both SURVIVED. The whole `RuntimeError("pfb_unbound.init_standard() failed")` path (exit status, message) is unexercised.
- Scenario: a regression there.
- Consequence: the proxy serves with a module that did not initialise: names are not blocked, or every query is a SERVFAIL, with no exit for the supervisor to act on. Further detail: a boot failure's traceback goes to the module's logger-backed stderr and the operator sees nothing.

## M186. Test gap: `module.deinit()` running at shutdown is not pinned
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:130-135`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:130-135`; `tests/dns_proxy/test_frontend_e2e.py:352`, `:470`
- What is wrong: a mutation removing the call survived. Tests assert the shim is uninstalled, stderr restored and exit 0 on SIGTERM; none observes `deinit`. Further detail: replacing the call with `pass` SURVIVED; the tests assert the stderr and `sys.modules` restores done by the `finally`.
- Scenario: a regression there.
- Consequence: the module's threads and queues are not stopped or flushed on every stop or restart; buffered counters and log rows are lost. Further detail: watcher threads, queues, database handles and the MaxMind reader are never stopped or flushed; queued writes lost on every stop.

## M187. Waits without a watchdog, next to a helper that has one
- Where: `tests/dns_proxy/test_connection_limits.py:204`, `:238`, `:262` (`await frontend.finished.get()`); `tests/dns_proxy/test_hostile.py:165-166`
- What is wrong: `_slot_freed` has a watchdog; these waits do not.
- Scenario: a handler that never finishes, or fewer than four replies.
- Consequence: the test ends at the 60 s alarm with "test exceeded 60 s: hung?" instead of the specific message, and is exposed to M134.

## M188. Test gap: fast failure when Unbound's port is closed is not pinned
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:608-610` (`_ReplyCatcher.error_received`); `tests/dns_proxy/test_no_module.py:310`; `tests/dns_proxy/test_privilege_drop.py:254`
- What is wrong: a mutation removing the handler body survived: dead-upstream tests still get SERVFAIL after the 5 s timeout, inside the 10 s watchdog.
- Scenario: a regression there; Unbound restarts.
- Consequence: every UDP query holds its slot and socket for the full timeout; the 512 slots fill and queries are dropped instead of answered SERVFAIL.

## M189. Test gap: RRs of one owner and type forming one rrset is not pinned
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:217-226`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3539`, `:7263`, `:7545`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:209`, `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:217-227`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3529-3545`, `src/usr/local/pkg/pfblockerng/pfb_unbound.py:7263`, `src/usr/local/pkg/pfblockerng/pfb_unbound.py:7545`; `tests/dns_proxy/test_unbound_shim.py:294`
- What is wrong: a mutation making every RR its own rrset survived; every fixture answer has one RR per owner and type. Further detail: `if True:` (never group); `owner = rr.name`; `max(...)` all SURVIVED. Every test zone has one address per name.
- Scenario: a regression; a name with several A or AAAA records.
- Consequence: the module is shown a different structure from Unbound's, so its reply log and CNAME checks act on wrong counts. Further detail: an ordinary answer with several A records, or a 0x20 mixed-case owner, reaches the module in a shape Unbound never produces: wrong address in `dns_reply.log`, CNAME validation walking different sets.

## M190. `RunningUnbound.zone` is the module-level `AUTHORITATIVE` dict, shared and never cleaned
- Where: `tests/dns_proxy/test_integration_unbound.py:58-68`, `:162`, `:463`; `tests/dns_proxy/test_integration_unbound.py:58-68`, `:182`, `:463`, `:574-575`
- What is wrong: both Unbound fixtures share it; tests add names to it, to `verdicts` and to `queries` and never remove them. Further detail: `unbound.zone[...] = ...` writes into the module constant shared by `unbound` and `observed_unbound`; `verdicts` and `queries` only grow.
- Scenario: any later test in the worker.
- Consequence: state outlives the test; harmless today only because every added name is a fresh uuid. Further detail: state from one test stays for all later tests of the worker; names are random, so no wrong verdict today; a later test asserting on the whole zone or `queries` would be order-dependent.

## M191. Test gap: a failed UDP bind closing the TCP socket already bound is not pinned
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:220-222`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:220-222`; `tests/dns_proxy/test_listen_errors.py`
- What is wrong: a mutation removing the cleanup survived. The occupant in every "port in use" test is a TCP listener, so `create_server` fails first and `opened` is empty. Further detail: removing the close loop SURVIVED. The tests make only the TCP bind fail, so `opened` is always empty on failure.
- Scenario: a regression; only the UDP port is taken (another DNS daemon on UDP 53).
- Consequence: the skipped address keeps a listening TCP socket nobody accepts from: clients connect and hang, while the log says the address was skipped. Further detail: TCP binds, UDP on the same port does not: the address is logged as skipped, yet a listening TCP socket stays open and unserved; TCP clients connect and hang.

## M192. Test gap: two report checks are unpinned, and two `MALFORMED` cases cannot fail
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:275`, `:283`; `tests/dns_proxy/test_upstream_observer.py:259-260`, `:268`
- What is wrong: mutations accepting an empty `qname` and skipping the option-code range check survived. `MALFORMED` has no empty-qname case. The cases "option code not a number" and "option code out of range" replace `opts` with a single bad option, removing the EDE15 option that makes the report an upstream block, so `_upstream_blocks(...) == []` holds whether or not the report is refused.
- Scenario: a report with a non-numeric or oversized option code.
- Consequence: it reaches the module; `int(o.code)` raises there and writes a stderr line per report instead of the single "malformed" warning.

## M193. The stand-ins for Unbound differ from Unbound in ways the tests rely on or cannot see
- Where: `tests/dns_proxy/frontend_helpers.py:112-122`, `:146-161`, `:228-232`
- What is wrong: (a) `FakeUnbound.answer` answers NXDOMAIN for any `(name, type)` not in the table, also when the name exists with another type (Unbound: NODATA with SOA); (b) a table entry `[]` gives NODATA without SOA; (c) no OPT record is returned to an EDNS query; (d) `_UdpUpstream` and `FakeProxyUpstream._tcp_client` never check the PROXYv2 signature, version or family.
- Scenario: `tests/dns_proxy/test_safesearch.py` AAAA and `www.` cases where only the A record is listed; a datagram without a header.
- Consequence: tests exercise the module's post-resolution pass on replies a real Unbound never sends; a missing header is not reported as such (two arbitrary bytes read as a length, `answer` raises in the protocol callback, the test sees a timeout).

## M194. Test gap: "a TCP client that never reads is dropped" passes for another reason
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:546`; `tests/dns_proxy/test_hostile.py:209`
- What is wrong: a mutation deleting the `drain()` line survived. The test sets `TCP_IDLE_TIMEOUT = 0.2`, which also bounds the next `readexactly(2)`; the client sends nothing more, so the read timeout closes the connection either way. It pins "a drain has a deadline", not "the reply is drained at all".
- Scenario: a regression removing the drain; a client keeps sending queries and never reads.
- Consequence: the proxy buffers replies without limit.

## M195. The observer Docker tests need the container's Unbound to read a 0700 temp dir and write a 0600 socket owned by the test user
- Where: `tests/dns_proxy/test_integration_unbound.py:184-192`, `:237`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:448`
- What is wrong: works only when the container's root is the real root.
- Scenario: Docker user-namespace remapping, or SELinux enforcing without a `:z` mount option; `--network host` on Docker Desktop.
- Consequence: Unbound does not start, or every observer test ends in "STUCK: the expected log line never came", with a message that does not name the cause. Not reproduced.

## M196. Compound boolean assertions print a bare `False` on failure
- Where: `tests/dns_proxy/test_hostile.py:110`, `:123`, `:203`, `:256`; `tests/dns_proxy/test_dot.py:168`, `:257`, `:347`; `tests/dns_proxy/test_listen_errors.py:171`, `:194`, `:197`; `tests/dns_proxy/test_frontend_e2e.py:108`, `:172`, `:245`, `:430`; `tests/dns_proxy/test_hostile.py:123-124`, `:203`, `:256`; `tests/dns_proxy/test_listen_errors.py:171`, `:194`; `tests/dns_proxy/test_connection_limits.py:407`
- What is wrong: the project rule requires expected vs actual on failure. `assert (len(reply) == 12 and dnswire.parse(reply).rcode == 1) is formerr` prints `assert False is True`. Further detail: compound `assert a and b` / `(...) is formerr` forms. Rule: testing.md L43 "On failure, print expected vs actual … bare 'False' matcher not acceptable".
- Scenario: any of those assertions fails.
- Consequence: the failure output does not say what differed. Further detail: on failure the failing value must be found by rerunning.

## M197. Test gap: `rep.ttl` being the minimum TTL is not pinned
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:227`; `tests/dns_proxy/test_unbound_shim.py:230`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:2750`
- What is wrong: a `max` mutation survived; the one assertion has a single RR.
- Scenario: a regression there.
- Consequence: the TTL the module logs for a multi-record answer is wrong.

## M198. A test has no assertion; its only oracle is a watchdog timeout
- Where: `tests/dns_proxy/test_hostile.py:209-237`; `tests/dns_proxy/test_hostile.py:209-237` (`test_a_tcp_client_that_stops_reading_loses_its_connection`: no assertion; `await asyncio.sleep(3600)` at `:215`); `tests/dns_proxy/test_unbound_shim.py:151-152`, `:180-181` (two "is a no-op" tests with no assertion)
- What is wrong: `scenario()` returns `rest` and the test discards it (`asyncio.run(scenario())  # a server that never closes fails at the watchdog`); line 227 opens the connection with no guard. Project rule: every test carries an assertion that fails on regression. Further detail: rule testing.md L17 principle 3 "NEVER coverage theater".
- Scenario: a regression in closing a client that stops reading. Further detail: (a) the server stops closing stalled clients: failure only after the 60 s guard, as a timeout; (b) firing an unregistered kind starts mutating state without raising: the shim tests still pass.
- Consequence: it shows as a 10 s timeout, not an assertion with expected vs actual. Further detail: regressions surface as a hang or not at all.

## M199. `tests/dns_proxy/conftest.py` inserts the shipped directory into `sys.path` for the whole session under generic module names
- Where: `tests/dns_proxy/conftest.py:17`; no `tests/dns_proxy/__init__.py`
- What is wrong: `sys.path.insert(0, str(PROTO_DIR))` at import; `tests/` and `tests/smoke/` have an `__init__.py`.
- Scenario: another test directory defines or imports a module named `dnswire`, `proxyv2`, `hang_guard` or `dot_helpers`.
- Consequence: the wrong module is imported for the rest of the session, depending on collection order.

## M200. Test gap: an unparseable chase reply being a SERVFAIL is not pinned
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:401`; `tests/dns_proxy/test_frontend_e2e.py:248`
- What is wrong: a mutation swallowing `WireError` in the chase survived; only the first forward has that test.
- Scenario: a regression; garbage from Unbound during a SafeSearch chase.
- Consequence: the module's baked address is returned instead of an error.

## M201. Smaller test faults with no consequence named
- Where: see below
- What is wrong: `tests/dns_proxy/test_upstream_observer.py:187-189`, `tests/dns_proxy/test_integration_unbound.py:556-559`: `row[5]`, `row[10]` on every `dnsbl.log` row (a shorter row is an `IndexError`); `tests/dns_proxy/test_unbound_shim.py:79-81`: `lines[1]`, `lines[2]`; `tests/dns_proxy/test_dnswire.py:161`: parametrisation calls `dnswire.encode` at collection; `tests/dns_proxy/test_hostile.py:245`: `PYTHONPATH` replaced not extended, `PYTEST_ADDOPTS` inherited by the nested pytest; `tests/dns_proxy/test_listen_errors.py:215-232`, `tests/dns_proxy/test_privilege_drop.py:131-140`: exact match on the child's whole stderr; `tests/dns_proxy/test_listen_errors.py:102`: `203.0.113.9` is "not an address of this box" only while `net.ipv4.ip_nonlocal_bind` is 0; `tests/dns_proxy/test_connection_limits.py` `test_a_new_overload_after_the_clients_drained_is_logged_again`: `frontend.stop()` not in a `finally`; `tests/dns_proxy/test_integration_unbound.py:235-241`: `serve_observer` runs outside the `try`, so a failure skips `frontend.stop()`; `tests/dns_proxy/test_frontend_e2e.py:372-381`: a `StreamHandler` never closed; all files: sources `127.0.0.2`, `.5`, `.6`, `.7`, `.9` bind only on Linux, `/proc` read in two files; upstream `("127.0.0.1", 9)` assumes no discard service; every run leaves `__pycache__` under `src/.../dns_proxy/` (present in the reviewed checkout).
- Scenario: not stated
- Consequence: not stated

## M202. Test gap: the chase's fresh random id is not pinned
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:399`, `:605`; `tests/dns_proxy/test_safesearch.py:144`
- What is wrong: a mutation fixing the id at 0 survived; the test named "...the chase is a fresh recursive one" asserts flags, question and OPT, not the id.
- Scenario: a regression there.
- Consequence: every chase carries id 0, and the UDP reply matcher accepts any datagram with those two bytes.

## M203. Test docstrings say `test_integration_unbound.py` "runs the same flows against a real Unbound"; it runs a subset
- Where: `tests/dns_proxy/test_frontend_e2e.py:3`; `tests/dns_proxy/test_safesearch.py:5`; `tests/dns_proxy/test_no_module.py:3`
- What is wrong: no noAAAA, `python_control`, non-query opcode, FORMERR, SERVFAIL or silent chase, AAAA chase, `www` variant, blocked chase target, caps.
- Scenario: not stated
- Consequence: those flows are evidenced against `FakeUnbound` only.

## M204. `test_dnswire.py` says packets are hand-built "so the codec is not graded against itself", but `_response()` uses the codec
- Where: `tests/dns_proxy/test_dnswire.py:1`, `:23-38`, `:56-72`, `:161-164`
- What is wrong: `_response()` is built with `dnswire.rr_from_text` and `dnswire.encode`; the round-trip test and all `len(_response())` truncation cases grade the parser against the encoder's own output. Only the count of `\xc0\x0c` and two rdata values are independent.
- Scenario: an encoder and parser that share a wrong assumption.
- Consequence: passes.

## M205. Test gap: no test forces the overlaps the shutdown and restart code must handle
- Where: `tests/dns_proxy/` as a whole
- What is wrong: not forced by any test: `stop()` with a TCP or UDP query in flight, a timeout on a reused upstream connection, a second instance on one module dir, TERM during boot, an observer report racing the reply of the same query, an Unbound restart under queries.
- Scenario: a regression in any of those paths.
- Consequence: it passes the suite.

## M206. A test name says the block answer "clears RD"; the code copies RD and RD=1 is never checked
- Where: `tests/dns_proxy/test_frontend_e2e.py:95-98`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:258`; `tests/dns_proxy/test_frontend_e2e.py:95-98`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:258`
- What is wrong: the test sends `rd=False` and asserts RD is 0, which is "RD copied"; with RD=1 the reply has RD=1. Further detail: the test only sends RD=0.
- Scenario: a regression that always clears (or always sets) RD on block answers.
- Consequence: it passes this test in one of the two directions; the name states a different behaviour. Further detail: misleading name; an always-clear mutation passes this test (another test catches it).

## M207. No test has a TCP and a DoT listener on one frontend, though the docstring says the cap scenarios cover the shared cap
- Where: `tests/dns_proxy/test_connection_limits.py:5-6`
- What is wrong: each test starts one listener kind on its own `Frontend`.
- Scenario: the cap is changed to per listener.
- Consequence: the suite stays green while the documented "128 TCP and DoT connections at once" doubles.

## M208. Failure-path tests assert less than their names claim, and several failure paths have none
- Where: `tests/dns_proxy/test_hostile.py:179-204`; `tests/dns_proxy/test_no_module.py:93`; `tests/dns_proxy/test_listen_errors.py:180`; `tests/dns_proxy/test_frontend_e2e.py:227-262`
- What is wrong: "...is one log line" tests send one query, so they cannot fail if the code logs per query. The DoT-off test covers two `DotConfigError` causes and no `OSError`. No test covers: the chase with a silent upstream, the silent non-QUERY forward, a timeout on a reused upstream connection, `stop()` or `deinit()` raising, `install()` on a missing directory, a module boot failure through `main()`.
- Scenario: the defects of entries M5, M3, M8, M26, M37, M40, M81, M93.
- Consequence: they pass the suite.

## M209. Failure of `forward` is pinned unevenly across its four call sites
- Where: `tests/dns_proxy/test_frontend_e2e.py:192-205`, `:227-233`, `:456-467`; `tests/dns_proxy/test_no_module.py:93-102`; `tests/dns_proxy/test_safesearch.py:199`
- What is wrong: the warning line is asserted only for the no-module path; the module WAIT path asserts rcode only; the opcode path and the chase have no silent-upstream assertion on the log, the opcode path none at all. Silence over the TCP upstream (`_TcpUpstream` returning None) is pinned for no path.
- Scenario: a regression that drops the WAIT-path warning, or changes the opcode or chase behaviour on silence.
- Consequence: the suite stays green.

## M210. The clause-shape test's socket filter cannot see a wildcard listener
- Where: `tests/dns_proxy/test_unbound_clause_shape.py:61-76`, `:128-135`
- What is wrong: "holds only loopback 5353 and 5354": `_sockets` keeps only rows whose address is exactly 127.0.0.1 or ::1.
- Scenario: a clause change that makes Unbound bind `0.0.0.0` or `::`.
- Consequence: the test stays green while Unbound holds port 53 on every address; the PR body's "Unbound sockets limited to loopback 5353 and 5354" then rests on the smoke test.

## M211. Two shim tests have no assertion (execute-only)
- Where: `tests/dns_proxy/test_unbound_shim.py:151-152`, `:180-181`
- What is wrong: `test_firing_a_kind_nobody_registered_is_a_no_op` and `test_firing_query_response_with_nobody_registered_is_a_no_op` only call the function.
- Scenario: a regression that fires some other callback.
- Consequence: it passes; the tests fail only if the call raises.

## M212. Test names that state no outcome
- Where: `tests/dns_proxy/test_proxyv2.py:17-34` (`test_ipv4_udp`, `test_ipv4_tcp`, `test_ipv6_udp`, `test_ipv6_tcp`, `test_signature_constant`)
- What is wrong: rule testing.md L19 principle 5 (names state the intended outcome).
- Scenario: not stated
- Consequence: a failure names an input, not the property broken.

## M213. Unpinned behaviours for which is named no user-visible defect
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:283`, `:378`, `:395`, `:398`, `:490-491`, `:500-503`, `:655-658`, `:750`, `:756`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:101`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:223-224`, `:256`, `:481`; `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:131-140`, `:158-171`, `:255-260`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:52-56`, `:60-67`; `tests/dns_proxy/test_dot.py:169`, `:346`; `tests/dns_proxy/test_unbound_shim.py:62`
- What is wrong: not stated
- Scenario: a regression in any of those.
- Consequence: it passes the suite.

## M214. A test docstring gives a run command the project does not use
- Where: `tests/dns_proxy/conftest.py:3` ("Run: python3 -m pytest tests/dns_proxy")
- What is wrong: CONTRIBUTING and testing.md prescribe `uv run pytest`.
- Scenario: not stated
- Consequence: a contributor bypasses the pinned toolchain; the `-n auto` addopts' dependency may be absent.

## M215. `pfb_upstream_observer.py` lacks `from __future__ import annotations` and type hints
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:24`, `:47`, `:60`, `:66`, `:70`, `:80`, `:95`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:24`, `:47`, `:60`, `:66`, `:70`, `:80`
- What is wrong: `.agents/context/lang-python.md` requires the import and type hints on new functions. `init_standard`, `deinit`, `inform_super`, `operate`, `relay_upstream_response` have neither parameter nor return annotations; `# noqa: BLE001` at line 95 names a rule the project does not select. Ruff and mypy do not catch it. Further detail: rule lang-python.md L5-6. The other five shipped files and the sibling modules follow it; mypy does not check `src/` strictly.
- Scenario: n/a (rule).
- Consequence: one new module out of step with the project rule and the other five.

## M216. `tests/dns_proxy/` has no `__init__.py`, so the strict `tests.*` mypy override may not bind it
- Where: `tests/dns_proxy/` (directory); `pyproject.toml` `[[tool.mypy.overrides]] module = "tests.*"`
- What is wrong: every other test directory is a package. Without `__init__.py` mypy names these modules `test_hostile`, `conftest`, ..., outside `tests.*`. `dnswire`, `pfb_dns_proxy`, `unbound_shim` are also not on `mypy_path`, so they resolve to `Any`.
- Scenario: an untyped def added to a test file.
- Consequence: `disallow_untyped_defs` would not catch it. Every def is annotated today.

## M217. The same pure derivation is run more than once on the same input
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:86`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:181-183`, `:467-468`, `:690`, `:741`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:217`, `:220`; `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:358-360`; `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:372-380` (`rtype.upper()` at `:376` and `:378`, `int(ttl)` at `:372` and `:380`); `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:86` (`int(port)` twice); `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:181-183` (`int(port)` twice); lesser: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:190` and `:253` (label-join expression twice), `_TEXT_RDATA` lambdas each calling `rest.strip()`
- What is wrong: project rule "normalize once". `int(port)` twice in one expression; `parse_hostport(args.upstream)` validated and discarded then recomputed; `task.exception()` twice; the rrset key tuple built twice; `rest.strip()` repeated in each record handler. No behaviour difference found. Further detail: rule coding.md L28 "Normalize once".
- Scenario: n/a.
- Consequence: clarity rule only. Further detail: no behaviour change today; the copies can drift.

## M218. Injected Unbound symbols are declared a second time, against the "declared once in the stub" rule
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:27-70`
- What is wrong: rule lang-python.md L23-25: "Unbound inject API symbols … declared once in `stubs/python/unboundmodule.py`". The test pins equality for integer constants only; function signatures can drift. The shim must exist at run time, so the rule as written does not provide for it.
- Scenario: not stated
- Consequence: not stated

## M219. Mode values are carried as free strings where the project rule asks for `Enum`/`Literal`
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:74-75`, `:78`, `:95-107`, `:346`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:411-413`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:74-75`, `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:78`, `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:103-107`, `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:346`; callers `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:411-413`
- What is wrong: the callback kind (`"reply"`, `"reply_servfail"`, `"query_response"`) and the log level are `str` keys in five places. Further detail: callback kinds and log levels are `str`. Rule: coding.md ADR-28 item 1 (`enum.Enum` / `typing.Literal`).
- Scenario: a typo in a kind. Further detail: a caller mistypes a kind.
- Consequence: a silent no-op, because `callbacks.get(kind)` returns `None`. Further detail: `test_firing_a_kind_nobody_registered_is_a_no_op` pins that an unknown kind does nothing, so a typo silently drops the callback and with it blocking or logging for that reply path.

## M220. `known-first-party` was not extended for the new shipped modules
- Where: `pyproject.toml` `[tool.ruff.lint.isort] known-first-party = ["pfb_unbound", "pfb_dnsbl_regex_rules"]`
- What is wrong: the new first-party modules are sorted as third-party in the tests' import blocks.
- Scenario: not stated
- Consequence: adding them later reorders imports in about 19 test files.

## M221. Mid-code docstrings exceed the 3-line comment budget, some carrying design rationale
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:385-391`, `:713-721`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:359-360` and others; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:1-53` (53-line module docstring), `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:385-392`
- What is wrong: the project rule sets a 3-line default and puts rationale in ADRs; function-contract facts are exempt. Further detail: rule coding.md L11 (comments state a constraint, at most 3 lines; rationale lives in `docs/misc/architecture-notes.md`, which describes the same design at L365-491).
- Scenario: n/a (rule).
- Consequence: depends on how much of each docstring is contract. Further detail: the copies will drift. Open: whether the limit applies to docstrings.

## M222. `# noqa: BLE001` for a rule the project does not select
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:95`
- What is wrong: ruff selection is `E`, `F`, `W`, `I`.
- Scenario: not stated
- Consequence: a suppression that suppresses nothing.

## M223. Hand alignment kept with `# fmt: skip`
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:50-51` (`_PKT_WIRE`), and the same marker in tests
- What is wrong: rule coding.md ADR-28 item 3 ("respect `ruff format`"); open whether that forbids opting lines out.
- Scenario: not stated
- Consequence: not stated

## M224. A licence header on one of six shipped files
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:1-20`; none on `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py`, `proxyv2.py`, `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py`
- What is wrong: inconsistent licensing statements across files that ship together; no written rule requires a header.
- Scenario: not stated
- Consequence: not stated

## M225. The whole `--no-module` mode has no production user
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:18`, `:25-28`, `:300`, `:323`, `:347-352`, `:687`, `:736`, `:745`, `:761`; `tests/dns_proxy/test_no_module.py`; `tests/dns_proxy/test_integration_unbound.py:383` onward; `tests/dns_proxy/test_privilege_drop.py:94`
- What is wrong: the only launcher never passes the flag. Removable: the flag, the `module is None` branches, the `assert module is not None`, the docstring paragraph, `test_no_module.py` and the no-module sections of two other test files (about 20 production and 400 test lines). The alternative is wiring the launcher (entry M13).
- Scenario: n/a.
- Consequence: unused code and tests.

## M226. Comments describe earlier states
- Where: `tests/dns_proxy/test_hostile.py:38` ("the bombs below cost the unfixed code seconds"); `tests/dns_proxy/test_no_module.py:79` ("# before: with the module, Unbound is never asked"); `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:3` ("the technique the repo's test suite uses with the stub")
- What is wrong: there is no unfixed code in this change; rule coding.md L11 "no review archaeology".
- Scenario: not stated
- Consequence: not stated

## M227. `max_udp_inflight` and `max_tcp_clients` constructor parameters exist only for tests
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:303-304`, `:309-310`, `:741`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:303-304`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:309-310`
- What is wrong: `serve()` never passes them; tests already monkeypatch module constants for the timeouts. About 6 lines; two ways of overriding a limit instead of one. Further detail: `serve()` builds `Frontend(module, parse_hostport(args.upstream), args.timeout)`; only tests pass the caps. Tests already monkeypatch `TCP_IDLE_TIMEOUT`/`TLS_HANDSHAKE_TIMEOUT` the same way. About 6 lines.
- Scenario: n/a.
- Consequence: a production seam with no production caller.

## M228. `serve(stop=, on_ready=)` and `main(argv)` parameters are always left at their defaults in production
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:707-712`, `:752-757`, `:765`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:707-712`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:752-757`
- What is wrong: passed only by tests (six files); the subprocess helper `frontend_helpers.running_proxy` already exists. About 10 production lines; a conventional seam. Further detail: `main()` calls `serve(parse_args(argv))` only; both keywords are passed only by six test scaffolds. About 8 lines plus docstring.
- Scenario: n/a.
- Consequence: test-only parameters in production code.

## M229. Save-and-restore of `builtins`, `sys.modules`, `sys.path` and `sys.stderr` serves no production need
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:424-434`, `:440-446`, `:457-459`, `:463-481`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:111`, `:116-118`, `:123-126`, `:133-135`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:424-481` (`_MISSING`, `_Saved`, `_saved`, `uninstall`), called from `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:124`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:134`
- What is wrong: production boots once and exits after `shutdown()`; restoring matters only when several boots share one interpreter (pytest). `install()` could be "inject, chdir, import" and `uninstall()`, `_Saved`, `_MISSING` and the stderr bookkeeping deleted (about 45 lines), with a test fixture restoring state. Further detail: in production `shutdown()` runs once, right before interpreter exit; the only observers are tests and the repo-wide conftest. (The `sys.stderr` restore has a stated production reason.) About 35 lines.
- Scenario: n/a.
- Consequence: over-built teardown.

## M230. The shim injects names into `builtins` that the hosted module never reads; three are not in the stub
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:44-51`, `:62`, `:66-70`, `:383-388`, `__all__`; `stubs/python/unboundmodule.py`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:75-78`, `:107`, `:7300-7632`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:44,45,47,49,66,67,70` and `__all__`
- What is wrong: `PKT_AA`, `PKT_TC`, `PKT_CD`, `PKT_AD`, `sec_status_bogus`, `sec_status_secure`, `sec_status_unchecked` occur 0 times in `pfb_unbound.py`; `MODULE_WAIT_SUBQUERY` and `sec_status_indeterminate` only in the `TYPE_CHECKING` import. The project rule says injected symbols are declared once in the stub; `PKT_AD`, `PKT_CD`, `PKT_TC` are absent from it. Further detail: `PKT_AA`, `PKT_AD`, `PKT_CD`, `PKT_TC`, `sec_status_bogus`, `sec_status_secure`, `sec_status_unchecked` are in `__all__` but not in `pfb_unbound.py`'s import list; `sec_status_unchecked` is read inside the shim, `PKT_AA` only by a test.
- Scenario: a module line that starts using one of the three.
- Consequence: about 20 removable lines (9 constants, 9 `__all__` entries, 4 `_PKT_WIRE` rows); the stub and the shim disagree on the injected set, so such a line type-checks nowhere.

## M231. Shim fields and properties are written or defined and never read in production
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:128-131`, `:159`, `:163-165`, `:174-176`, `:187-189`, `:210-216`, `:261-271`, `:292-294`, `:322-323`, `:327`, `:329`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:289`, `:354`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:72`, `:129`, `:131`, `:161`, `:163-165`, `:174-176`, `:187-189`, `:214-215`, `:224`, `:245`, `:267-268`, `:271`, `:294`, `:310`, `:322-323`, `:329`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:289`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:354`
- What is wrong: `rrsig_count`, `rr_ttl`, `ns_numrrsets`, `ar_numrrsets`, `rrset_count`, `query_info.qname`, `qclass_str`, `default_ttl`, `.question`, `.additional`, `ReplyAddr.port`, `module_env.cfg`, `.worker`, `query_flags` have 0 occurrences in `pfb_unbound.py`; `client_port` is `0` at both call sites. Tests read some. About 25-30 lines. Open: a `getattr` reach, and whether the RRSIG attach branch has a reader. Further detail: `rr_ttl`, `rrsig_count`, `rrset_count`, `authoritative`, `qname`, `qclass_str`, `default_ttl`, `question`, `additional`, `ReplyAddr.port`, `module_env.cfg/worker`, `module_qstate.query_flags`, `_MODULE_COUNT = 16` (only `MODULE_ID` 0 is indexed); `client_port` is always 0. Only `tests/dns_proxy/test_unbound_shim.py` reads them. About 30 lines plus tests.
- Scenario: n/a.
- Consequence: unread code.

## M232. Text and names left from the prototype: issue #3512, "pfB-DNS", `PROTO_DIR`
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:1`, `:18`, `:671`; `tests/dns_proxy/test_no_module.py:1`; `tests/dns_proxy/test_integration_unbound.py:383`; `tests/dns_proxy/frontend_constants.py:13`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:1`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:671`; `tests/dns_proxy/frontend_constants.py:13` (`PROTO_DIR`, 14 uses); `tests/dns_proxy/frontend_helpers.py`, `tests/dns_proxy/frontend_constants.py`, `tests/dns_proxy/test_frontend_e2e.py`; class `Frontend` in `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py`; `tests/dns_proxy/test_integration_unbound.py:43,188` (`pfb-dns-frontend-unbound`, `pfb-frontend-unbound-`); `tests/dns_proxy/test_connection_limits.py:33` (`WatchedFrontend`)
- What is wrong: the module docstring and argparse description name issue #3512 while the PR fixes #3515; "pfB-DNS" appears in docstrings but in no shipped setting or UI text; the shipped directory is still `PROTO_DIR` in tests (15 uses). Further detail: the module docstring and argparse description say "issue #3512"; the PR body says "Fixes #3515" and the architecture notes are titled for #3515. Further detail: the shipped directory, service, log and setting are all "dns_proxy"; `PROTO_DIR` now names the shipped directory.
- Scenario: `--help`.
- Consequence: `--help` and the docstring point at the prototype issue; cosmetic. Further detail: an operator or maintainer following the breadcrumb lands on the prototype issue.

## M233. `register_inplace_cb_reply_cache` / `_reply_local` store callbacks that are never fired
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:104-105`
- What is wrong: the names must exist and return True, but `callbacks["reply_cache"]` and `["reply_local"]` are written and never read.
- Scenario: not stated
- Consequence: not stated

## M234. `ExtState` is a 16-slot wrapper class where one slot is used
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:72`, `:308-316`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:324-325`
- What is wrong: every access is index `MODULE_ID` (0); `self.ext_state = [0]` would do (about 10 lines).
- Scenario: n/a.
- Consequence: over-built.

## M235. `RRSets.__getitem__` is a list subclass for one behaviour whose need is unproven
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:145-151`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:2735-2742`
- What is wrong: it returns `None` past the end and also overrides slices for no reader. The module's `rrsets[0]` reads are guarded by truthiness.
- Scenario: n/a. Open: whether `src/usr/local/pkg/pfblockerng/pfb_unbound.py:2735` runs for replies with zero rrsets.
- Consequence: possibly over-built.

## M236. `_free_port` duplicates `free_port`
- Where: `tests/dns_proxy/test_integration_unbound.py:149-152` vs `tests/dns_proxy/dot_helpers.py:23-26`
- What is wrong: not stated
- Scenario: not stated
- Consequence: not stated

## M237. The Docker probe and image build block is duplicated
- Where: `tests/dns_proxy/test_unbound_clause_shape.py:82-88` vs `tests/dns_proxy/test_integration_unbound.py:174-180`
- What is wrong: not stated
- Scenario: not stated
- Consequence: not stated

## M238. CLI options and generality no caller uses, and `--upstream` parsed twice
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:11-12`, `:15`, `:179-183`, `:674-678`, `:690`, `:741`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:11-19`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:302`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:308`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:674-686`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:723-734`
- What is wrong: the launcher never passes `--timeout` and always passes the defaults for `--upstream` and `--module-dir`. `parse_hostport` accepts `[v6]:port` brackets although the upstream is always `127.0.0.1:port`; `parse_args` validates and discards the result and `serve()` parses again; `Frontend.__init__` repeats the `5.0` default. Further detail: `--timeout` is never passed; `--pfsense-config`, `--upstream 127.0.0.1:5353`, `--module-dir /var/unbound` are always passed as their own defaults; `--user unbound` and `--listen` are always passed, so the "keep root" branch and `args.listen or ["127.0.0.1"]` never run in production. About 15 lines plus help text.
- Scenario: n/a.
- Consequence: about 8 removable lines.

## M239. The packed DNSBL VIP is computed six times, two ways
- Where: `tests/dns_proxy/test_safesearch.py:35`, `tests/dns_proxy/test_no_module.py:38`, `tests/dns_proxy/test_integration_unbound.py:53`, `tests/dns_proxy/test_frontend_e2e.py:35`, `tests/dns_proxy/test_dot.py:42`, `tests/dns_proxy/test_listen_errors.py:34`
- What is wrong: not stated
- Scenario: not stated
- Consequence: not stated

## M240. `dot_exchange` and `open_dot` duplicate the TLS connect; `open_dot(source=)` is never passed
- Where: `tests/dns_proxy/dot_helpers.py:87-122`
- What is wrong: not stated
- Scenario: not stated
- Consequence: not stated

## M241. Label serialisation is written three times
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:190`, `:253`, `:313-325`
- What is wrong: `encode_name()` and `_expand_rdata()` carry the same join; `put_name()` in `encode()` writes labels a third way.
- Scenario: n/a.
- Consequence: duplicated code.

## M242. Test-helper parameters nobody passes
- Where: `tests/dns_proxy/dot_helpers.py:29` (`name`), `tests/dns_proxy/frontend_helpers.py:135` (`delay`), `tests/dns_proxy/frontend_constants.py:69` (`timeout`), `tests/dns_proxy/test_safesearch.py:100` (`client`)
- What is wrong: not stated
- Scenario: not stated
- Consequence: not stated

## M243. Test helpers are copied between files although shared helper modules exist
- Where: `quiet_boot` (`tests/dns_proxy/test_upstream_observer.py:377`, `tests/dns_proxy/test_listen_errors.py:51`); `_Collector` (`tests/dns_proxy/test_hostile.py:138`, `tests/dns_proxy/test_no_module.py:62`); `_framed` (`tests/dns_proxy/test_connection_limits.py:83`, `tests/dns_proxy/test_no_module.py:58`); `_answers` (`tests/dns_proxy/test_frontend_e2e.py:54`, `tests/dns_proxy/test_safesearch.py:105`, variant `tests/dns_proxy/test_integration_unbound.py:246`); `_resolve` (three files); `_hdr` (`tests/dns_proxy/test_hostile.py:41`, `tests/dns_proxy/test_dnswire.py:15`); the `serve(args, stop=stop, on_ready=ready.set_result)` harness block in six files; `tests/dns_proxy/test_upstream_observer.py:376-412`; `tests/dns_proxy/test_listen_errors.py:50-86`; `tests/dns_proxy/test_no_module.py:231-273`; `tests/dns_proxy/test_privilege_drop.py:72-105`; `tests/dns_proxy/test_dot.py:228-254`; `tests/dns_proxy/test_frontend_e2e.py:476-499`; `_framed`/`_Collector` (`tests/dns_proxy/test_no_module.py:58-67`, `tests/dns_proxy/test_connection_limits.py:83-84`, `tests/dns_proxy/test_hostile.py:138-143`); `_hdr` (`tests/dns_proxy/test_hostile.py:41`, `tests/dns_proxy/test_dnswire.py:15`); `_answers` (three files); `_resolve`/`_resolve_timed`/`_frontend` (five); dnsbl.log CSV row parsers (three); the length-prefixed read (seven places)
- What is wrong: about 80-100 duplicated test lines; a harness fix (for example the "serve() ended before it was ready" handling only `test_listen_errors.py:74-78` has) does not reach every copy. Further detail: `quiet_boot` is byte-identical in two files; `boot_without_log_files` and the stop/ready/`"STUCK: serve() was not ready in time"` block are written six times. About 120 lines. Further detail: about 60 lines movable to `frontend_helpers.py`.
- Scenario: n/a.
- Consequence: duplicated helpers.

## M244. The cert refid literal is restated instead of imported
- Where: `tests/dns_proxy/test_integration_unbound.py:360,419` vs `dot_helpers.REFID`
- What is wrong: not stated
- Scenario: not stated
- Consequence: not stated

## M245. `REPO` duplicates `REPO_ROOT`
- Where: `tests/dns_proxy/test_unbound_clause_shape.py:22` vs `tests/dns_proxy/frontend_constants.py:11`
- What is wrong: not stated
- Scenario: not stated
- Consequence: not stated

## M246. `pfsense_dot.py` re-implements in Python what the PHP side and pfSense already do
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` (whole, 114 lines); `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:17`, `:680-685`; `tests/dns_proxy/dot_helpers.py`; most of `tests/dns_proxy/test_dot.py`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4040-4043`
- What is wrong: finding the Resolver's certificate, walking the CA chain, defaulting `tlsport` to 853. `--pfsense-config` is always its default. A smaller construction: the launcher passes `--dot-port N --dot-cert FILE --dot-key FILE` and the proxy keeps only `server_context`. Open: whether key material on disk for the proxy's lifetime is acceptable, and whether a restart-free reload is planned.
- Scenario: n/a.
- Consequence: roughly 90 production lines plus XML, base64, chain walk and temp directory handling that may be avoidable.

## M247. A hand-written per-test alarm duplicates `pytest-timeout`, which the repository already pins
- Where: `tests/dns_proxy/hang_guard.py` (31 lines), `tests/dns_proxy/conftest.py:15`, `tests/dns_proxy/test_hostile.py:240-256`; `pyproject.toml` (`pytest-timeout==2.4.0` in the `smoke` group)
- What is wrong: the change adds its own SIGALRM fixture, an env var `PFB_TEST_TIMEOUT` and a nested-pytest test of the fixture; about 50 lines. Not checked: whether the project deliberately keeps the plugin out of `dev`.
- Scenario: not stated
- Consequence: not stated

## M248. The same RR type, class and rcode numbers are defined two and three times
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:29-40`, `:53-54`; `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:22-33`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:86-87`, `:409-416`; `stubs/python/unboundmodule.py:79-147`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:29-40` vs `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:22-33`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:53-54` vs `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:86-87`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:51`; `stubs/python/unboundmodule.py`
- What is wrong: `dnswire.TYPE_*` vs `shim.RR_TYPE_*`; `CLASS_IN` vs `RR_CLASS_IN`; rcodes split between proxy and shim, so `resolve()` mixes `RCODE_SERVFAIL` and `shim.RCODE_NOERROR`; a third copy in the stub. Further detail: RR type numbers in both shim and codec; RCODEs split between shim and proxy with bare `2`/`5` in `resolve`; the AD bit is the literal `0x0020` in `_PKT_WIRE`; the repo stub holds the values a third time.
- Scenario: n/a.
- Consequence: about 15 lines and a place where copies can drift.

## M249. `TYPE_SRV`, `Message.opcode` and `make_opt(udp_size=)` are unused
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:31`, `:118-120`, `:123`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:247`, `:337`; `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:118-120`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:337`; `tests/dns_proxy/test_dnswire.py:51`; `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:24,27,28,31`, `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:63-64,67-69,71`
- What is wrong: `TYPE_SRV` and `Message.opcode` are used only in tests; `resolve()` recomputes the opcode by hand; the single `make_opt` caller never passes `udp_size`. About 6 lines. Further detail: `resolve()` computes `(flags >> 11) & 0xF` by hand on the raw header. Further detail: `TYPE_SRV` is referenced only by a test; `TYPE_NS`, `TYPE_PTR`, `TYPE_MX` only as `_NAME_LAYOUTS` keys; layouts for MD, MF, MB, MG, MR, MINFO (correct per RFC 3597 section 4; a judgement call).
- Scenario: n/a.
- Consequence: unused units.

## M250. Four tests test a 3-line test helper with one caller
- Where: `tests/dns_proxy/test_connection_limits.py:412-447` (`_tracebacks_logged`)
- What is wrong: not stated
- Scenario: not stated
- Consequence: not stated

## M251. No-module test variants re-run code that never looks at the module
- Where: `tests/dns_proxy/test_no_module.py:105-117`, `:175-220` vs `tests/dns_proxy/test_frontend_e2e.py:208-224`, `tests/dns_proxy/test_hostile.py:146-176`, `tests/dns_proxy/test_connection_limits.py:188-218`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:334-347`
- What is wrong: the header checks, QR drop, FORMERR and both cap checks run before or without reading `self.module`; four tests (about 60 lines) cover the same lines as the module-mode tests.
- Scenario: not stated
- Consequence: not stated

## M252. Handling for a dual-stack wildcard listener that production does not create
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:163-176`; `src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:15-16`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:163-176`; `tests/dns_proxy/test_frontend_e2e.py:336-349`
- What is wrong: the launcher passes explicit addresses only and TCP sockets are v6-only, so neither an IPv4-mapped peer nor a peer of the other family can appear; the family-mismatch `ValueError` in `proxyv2.header` is then unreachable. Open: whether `pfb_dns_proxy_listen()` ever emits `::` or `0.0.0.0`. Further detail: `bind()` makes one socket per concrete address and the rc script passes enumerated addresses, so a `::ffff:a.b.c.d` peer and a local address of the other family occur only with a hand-passed `--listen ::` on a `v6only=0` host. The scope-id strip is reachable. Assumed: `pfb_dns_proxy_listen()` never emits `::` or `0.0.0.0`.
- Scenario: `--listen ::` by hand only.
- Consequence: about 10 lines for a case that does not occur where the code runs.

## M253. Tests that restate a constant or an argparse default
- Where: `tests/dns_proxy/test_connection_limits.py:245-247,356-357`; `tests/dns_proxy/test_proxyv2.py:17-18`; `tests/dns_proxy/test_no_module.py:226-228`; `tests/dns_proxy/test_dot.py:293-297`; `tests/dns_proxy/test_privilege_drop.py:39-41`; `tests/dns_proxy/test_frontend_e2e.py:392-396`
- What is wrong: `assert TCP_IDLE_TIMEOUT == 30.0`, `assert TLS_HANDSHAKE_TIMEOUT == 10.0`, `assert proxyv2.SIGNATURE == SIGNATURE`, four "CLI default is X" tests; each fails only when someone edits the literal.
- Scenario: not stated
- Consequence: not stated

## M254. `ensure_stderr_sink` guards a missing or unwritable log directory that the docstring says exists on pfSense
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:84`, `:104-108`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:84`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:104-108`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:117`; `tests/dns_proxy/test_frontend_e2e.py:367-381`
- What is wrong: the scenario is a development or CI host. If it cannot occur where the proxy runs, the function, its constant and two tests go (about 8 production lines). Open: owner and mode of `/var/log/pfblockerng` on an installed system. Further detail: on pfSense the directory exists and `unbound` already writes `py_error.log` there, so the branch looks like a development-host guard in shipped code. Assumed: ownership/mode of the directory on the appliance; if `unbound` cannot write it there, this is needed.
- Scenario: n/a.
- Consequence: possibly unneeded code.

## M255. `parse_hostport(args.upstream)` runs twice
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:690`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:741`
- What is wrong: once in `parse_args` to validate (result discarded), again in `serve()`.
- Scenario: not stated
- Consequence: not stated

## M256. The type-name table may be larger than its readers need
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:35-57`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:350`, `:362`
- What is wrong: 21 entries; readers are two warnings, `query_info.qtype_str` and `RRSetKey.type_str` (compared against a handful of names). Trimming saves a few lines; the names also reach log rows, so the author likely keeps it. (Entry M36 claims the opposite: the table is too small.)
- Scenario: n/a.
- Consequence: possibly unused entries.

## M257. One socket name is defined in two files with only comments linking them
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:92-94` (`OBSERVER_SOCKET`); `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:41` (`SOCKET`)
- What is wrong: the observer runs inside Unbound and cannot import the proxy, so the duplication is forced; a one-line test asserting equality would replace the two comments. Not checked whether one exists.
- Scenario: n/a.
- Consequence: the two constants can drift.

## M258. Report validation is sized for a hostile sender on a 0600 socket whose only writer is the shipped observer
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:95-97`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:263-291`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:319`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:427-429`; `tests/dns_proxy/test_upstream_observer.py:227-300`
- What is wrong: twenty-six malformed shapes and a warn-once flag guard against a peer that would have to be root or `unbound`. The three content-derived caps (option count, option size, qname length) have a need. Stated shrink: three size caps plus one `except (ValueError, TypeError, KeyError)`; about 15 product and 40 test lines. A judgement call on a trust boundary.
- Scenario: not stated
- Consequence: not stated

## M259. The same behaviour is asserted twice under one test name, against a fake and a real Unbound
- Where: `tests/dns_proxy/test_frontend_e2e.py:176`; `tests/dns_proxy/test_integration_unbound.py:302` (`test_cname_chain_reaching_a_blocked_name_gets_the_block_answer`)
- What is wrong: both send `alias.example.` and assert the VIP answer and one `dnsbl.log` row. Possibly intended layering.
- Scenario: n/a.
- Consequence: if the integration file always runs in CI, the fake-based copy adds nothing.

## M260. `config_xml(enablessl=)` models a key the code never reads
- Where: `tests/dns_proxy/test_dot.py:126-137,224`; `tests/dns_proxy/test_privilege_drop.py:59`; `tests/dns_proxy/dot_helpers.py:72,80`
- What is wrong: `pfsense_dot.read_settings` does not read `unbound/enablessl`; one test shows that, two more pass `enablessl=False` where it cannot matter.
- Scenario: not stated
- Consequence: not stated
