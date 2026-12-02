# sibling-parity review, pfBlockerNG#3517 (head 8ce115ea)

Pre-walk: used the existing file `prewalk-sibling-parity.md`; no subagent was launched (per the task change).
Ran one thing: a 20-line asyncio probe outside the checkout (Python 3.13.5, loopback) for candidate 1. No project
test was run. Paths below are relative to `src/usr/local/pkg/pfblockerng/dns_proxy/` unless they start with
`tests/` or `src/`.

## 1. Candidates

| # | Reach | Confidence | Where | What is wrong | Scenario | Consequence | Reasoning / what would settle it |
|---|---|---|---|---|---|---|---|
| 1 | hostile | sure for the asyncio mechanism (probed), likely end to end | `pfb_dns_proxy.py:545-552` (also `:513`, `:491`) | A plain-TCP client that never reads is "dropped" with `writer.close()`, which does not close a socket that still has unsent data. The slot is released (`_clients.discard`) while the descriptor and the write buffer stay. The DoT sibling does not share this: the TLS transport aborts after its shutdown timeout (30 s by default). `outside lens` for the cap bypass itself; in lens as a TCP/DoT difference in the "clean up" job. | Client opens a TCP connection with a tiny receive window, pipelines queries for a listed name (answered locally, no Unbound needed) and never reads. After the buffer passes asyncio's high-water mark `drain()` blocks, times out after `TCP_IDLE_TIMEOUT`, the handler runs `finally`. Client keeps the connection open and repeats with new connections. | The 128-connection cap does not bound descriptors or memory: each "dropped" connection keeps its fd and 64 KiB+ of buffer for as long as the peer holds the connection. Enough of them and the proxy cannot accept or open upstream sockets: DNS for the LAN stops. | `_SelectorSocketTransport.close()` only removes the reader when the buffer is non-empty; the fd closes when the buffer drains. Probe: server writes 8 MiB to a peer that does not read, `wait_for(drain, 0.3)` times out, `writer.close()`; 3 s later `/proc/self/fd/<fd>` is still a socket. `transport.abort()` is what releases it. The test that covers this job (`tests/dns_proxy/test_hostile.py:209`) replaces `drain` with a sleep after the reply was fully written, so the real close with pending data is never exercised. |
| 2 | supported | sure (by reading) | `pfb_dns_proxy.py:337-338` | Of the three sites that forward a client query, the non-QUERY-opcode site alone does not turn "no reply from Unbound" into a SERVFAIL plus a warning (`:348-351` no-module and `:360-363` module both do). It returns `None`. | A NOTIFY, UPDATE or STATUS message arrives while Unbound is restarting, is slow, or drops it. | UDP client: silence. TCP/DoT client: no reply at all and the connection stays open (the handler writes nothing for `None`, `:544`), so the client waits for its own timeout; nothing is logged. The docstring (`:26-27`) says "silence is a SERVFAIL". | `tests/dns_proxy/test_frontend_e2e.py:192` pins only the answered case. Same site also skips the RR-count and parse checks by design; the missing job is only the silence handling. |
| 3 | default | sure (by reading) | `pfb_dns_proxy.py:643-659` | `_TcpUpstream` retries after any failure on a reused connection, not only after "Unbound closed it while idle" as the comment says. A timeout (Unbound is slow for this name) on the second or later query of a client connection closes the upstream, opens a new one and sends the query again. The UDP sibling `_forward_udp` (`:613-629`) never retries. Each stage (connect, length, body) also has its own `timeout`, and `drain()` (`:652`) has none. | A DoT or TCP client that keeps its connection (Android Private DNS, a stub resolver) asks for a name Unbound cannot resolve within 5 s, as its second query. | The client waits about 10 s for the SERVFAIL where a UDP client waits 5 s (worst case 6 x `--timeout`); Unbound gets the same query twice; `--timeout` ("wait for Unbound before answering SERVFAIL") means different times per transport and per position in the connection. | `reused` is computed before the attempt and the `except` clause does not look at which error occurred (`TimeoutError` vs `IncompleteReadError`). `tests/dns_proxy/test_hostile.py:279` pins only the closed-while-idle case. |
| 4 | hostile / supported | likely | `pfb_dns_proxy.py:361-363`, `:350`, with `:567-571` and `:508-512` | The logging job is done differently across siblings: an overload burst costs one line (UDP and TCP), a malformed observer report one line for the process (`:427-429`), but "no reply from Unbound for <name>" is written for every query, with no guard. | A client that Unbound's access control drops (`deny`), or any client while Unbound is down or reloading, sends queries. Unbound stays silent; each query waits `--timeout`, then logs one warning and gets a SERVFAIL. | `dns_proxy.log` (not rotated, PR body "Known limits") grows by one line per query from an unauthenticated sender. The same queries each hold one of the 512 UDP in-flight slots for 5 s, so about 103 unanswered queries per second make the proxy drop everyone's UDP queries; and a sender Unbound would have ignored now gets a SERVFAIL (sent to a spoofed source too). The last two are `outside lens`. | Reading only. Settle: start the proxy with an upstream that drops, send 1000 queries, count log lines. |
| 5 | supported | likely | `pfb_dns_proxy.py:553-554`, `:587-588` | "One log line per burst" is re-armed only when the count reaches zero (`not self._clients`, `udp_inflight == 0`). A cap that is hit, relieved and hit again without a full drain is silent the second time. | One long-lived DoT client stays connected (normal for Private DNS). A connection flood hits the cap once: one line. Every later flood, days apart: nothing, because `_clients` never became empty. | The operator sees one overload line for the lifetime of the process while clients keep being turned away. More likely on the TCP/DoT member (persistent connections) than on UDP (in-flight count does reach 0 on a quiet LAN). | `tests/dns_proxy/test_connection_limits.py:221` pins only the fully drained case; UDP has no re-arm test at all (see 11c). |
| 6 | latent | likely | `pfb_dns_proxy.py:210-219` | `bind()` gives the two sockets of one address different options: `socket.create_server` sets `IPV6_V6ONLY=1` and `SO_REUSEADDR` on the TCP socket; the UDP socket gets neither, so its v6-only state is the OS default. | `--listen :: --listen 0.0.0.0` on a host where `net.inet6.ip6.v6only=0` (Linux default; FreeBSD when the sysctl is changed). UDP `[::]` is dual-stack, so UDP `0.0.0.0` fails with EADDRINUSE, and `bind()` then drops the whole `0.0.0.0` listener, its TCP socket included. | IPv4 clients have no TCP listener (and no DoT, same helper); IPv4 UDP arrives on the v6 socket as mapped addresses. One warning line says "cannot listen on 0.0.0.0:53: Address already in use". | The launcher passes explicit addresses only (`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3962-4038`), hence latent. `proxy_endpoints` (`:170-176`) has code for exactly this dual-stack wildcard case, so the mode is meant to work. |
| 7 | supported | suspicion | `pfb_dns_proxy.py:399-402`, `:256-260` | The SafeSearch chase treats a UDP reply like a TCP one: the TC bit of the chased reply is ignored, and the answer the proxy then builds (`_answer`) is not checked against the UDP client's size (no EDNS: 512; the chase itself always advertises 1232 when the client had an OPT, whatever size the client advertised). | UDP client asks for a SafeSearch CNAME name; the target's answer is truncated by Unbound (TC=1, answers dropped) or just fits the limit. | Truncated chase: the module sees a lone CNAME and answers with its baked address, without TC, so the UDP client never retries over TCP and gets a different answer than a TCP/DoT client asking the same question. Fitting chase plus the planted CNAME: a UDP reply larger than the client allowed. | Needs a target RRset near the limit, so rare. Settle: FakeUnbound returning TC=1 for the target over UDP, compare with the TCP answer. |
| 8 | latent | suspicion | `pfb_dns_proxy.py:487-503` vs `:460-468`, `:480` | Shutdown treats the transports differently: UDP queries are tracked tasks, cancelled and awaited in `stop()`; TCP/DoT handler tasks belong to `asyncio.start_server`, are not tracked, not cancelled and not awaited, and `server.wait_closed()` is not awaited. `serve()` then runs `shutdown(module)` (`:760-762`). | A TCP/DoT handler is inside `await forward(...)` when the stop signal arrives. | Under `asyncio.run` the leftover handlers are cancelled at loop teardown, after the module's `deinit`. Where the loop lives on after `serve()` returns (the tests call `serve()` as a task; any embedding), such a handler resumes and calls `module.operate` on a module that was de-initialised and whose shim names were removed from `builtins`. | I did not find a production path that keeps the loop running, so this is latent. |
| 9 | latent | suspicion | `pfb_dns_proxy.py:465-468` vs `:515-554` | An unexpected (non-OSError) exception is reported through different channels per transport: UDP through `_task_done` and `shim.log_err` (the proxy log, one line); TCP/DoT through asyncio's "Unhandled exception in client_connected_cb" on the `asyncio` logger, which has no handler, so it falls to `sys.stderr`, which after `boot()` is the module's logger (`:118`). | A reply longer than 65535 bytes reaches `struct.pack("!H", len(reply))` at `:545` (`struct.error`): possible when `_answer` re-encodes a chased TCP answer, because `dnswire.encode` does not compress names inside rdata (`dnswire.py:5`) and adds the CNAME. | TCP/DoT: the connection dies with a traceback in the module's error log (or nowhere), not in `dns_proxy.log`. UDP: the oversize `sendto` error goes to the default `error_received`, a silent drop. | Mechanism read, reach needs an answer close to 64 KiB. |
| 10 | latent | sure (by reading) | `pfb_dns_proxy.py:670-693`, `:224` | Option validation is uneven: `--upstream` is checked with `parser.error`; `--port`, `--timeout` and `--listen` are not. | `--port 70000`: `OverflowError` from `create_server`, which is not an `OSError`, so `bind()` re-raises it and the process dies with a traceback instead of exit 1 and "cannot listen". `--timeout 0` or a negative value: every forwarded query is a SERVFAIL. `--listen somehost` that does not resolve: `socket.gaierror` has an EAI code in `errno`, so the reason printed is `os.strerror(-2)`, "Unknown error -2". | Wrong or missing message for an operator who runs the proxy by hand; the launcher always passes valid values (`src/.../pfblockerng.inc:4042-4061`). | Reading only. |
| 11 | n/a (tests) | sure (by reading) | see sub-rows | Members are not tested alike (obligation 5): | | A regression in the unpinned member passes the suite. | |
| 11a | | | `tests/dns_proxy/frontend_helpers.py:182-232`, `tests/dns_proxy/test_frontend_e2e.py:456` | `FakeProxyUpstream(silent=True)` silences only its UDP side. No test makes the TCP upstream silent, refuse, or stall mid-reply, so every timeout branch of `_TcpUpstream` (`pfb_dns_proxy.py:647-658`) except closed-while-idle is unpinned, while UDP silence is pinned three times. | | Candidate 3 lives in that gap. | |
| 11b | | | `tests/dns_proxy/test_hostile.py:209` | "A client that stops reading loses its connection" runs for plain TCP only (the cap and idle tests run for `tcp` and `dot`, `test_connection_limits.py:73`), and it fakes `drain`, so neither member's real close is tested. | | Candidate 1 lives in that gap. | |
| 11c | | | `tests/dns_proxy/test_connection_limits.py:221` vs `tests/dns_proxy/test_hostile.py:146` | The re-arm of the overload line is pinned for TCP/DoT, not for UDP (`udp_overloaded = False`, `pfb_dns_proxy.py:587-588`, can be deleted with the suite green). | | | |
| 11d | | | all of `tests/dns_proxy/` | No test binds or serves an IPv6 listener: `::1` appears only as an argument-parsing value (`test_frontend_e2e.py:395`) and in pure-function tests. Production always passes `--listen ::1` (`src/.../pfblockerng.inc:3554`, `:4037`). The `AF_INET6` branch of `bind()`, the IPv6 UDP socket, and an INET6 PROXYv2 header from a real 4-tuple peer are unpinned. | | | |
| 11e | | | `tests/dns_proxy/test_integration_unbound.py:452`, `:593` | Concurrent bypassed/filtered clients and upstream-block attribution are parametrised over `udp` and `tcp`, not `dot`. | | | |
| 11f | | | `tests/dns_proxy/test_listen_errors.py:38-42`, `:106`, `:137` | "Port in use" is made with a TCP occupant only, so the branch where TCP binds and UDP fails (`pfb_dns_proxy.py:219`, which must also close the TCP socket) is unpinned; the DoT bind-error test is not run over the same `UNBINDABLE` cases as the plain one. | | | |
| 11g | | | `tests/dns_proxy/test_no_module.py:175` | Without a module the cap is pinned for plain TCP and UDP, not DoT; the idle timeout and handshake deadline are not pinned without a module at all (shared code today). | | | |
| 12 | latent | sure (by reading) | `pfb_dns_proxy.py:18`, `:687`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4061` | The `--no-module` mode is a family member with no caller: the only launcher never passes it. In that mode the upstream reply is relayed unparsed (`:348-352`), where the module mode parses it and answers SERVFAIL when it cannot (`:365`, `:377-381`). | Unbound (or whatever answers on the upstream port) returns bytes that are not a DNS message. | Module mode: SERVFAIL. No-module mode: the bytes go to the client as they are (over UDP even a 2-byte datagram that matches the id, `:605`). | Difference is stated nowhere; the docstring says only "relayed as it is". |
| 13 | supported | suspicion (rests on memory) | `pfb_upstream_observer.py:83-94` vs `pfb_dns_proxy.py:95-97`, `:275-287` | Sender and receiver of the observer report do not share their limits: the proxy accepts up to 8 options of 4 KiB each; the observer has no cap and sends one Unix datagram, whose maximum size on FreeBSD (`net.local.dgram.maxdgram`) is, from memory, 2048 bytes on 13 and 8192 on 14. More than 8 options, or a too-large datagram, loses the whole report. | An upstream reply with a long EDE extra-text plus other options, or more than 8 options. | `EMSGSIZE` is an `OSError`: swallowed without a line (`pfb_upstream_observer.py:92-93`); over 8 options: dropped by the proxy with a once-only "malformed" warning. The upstream block is not logged, where the module inside Unbound would have logged it. | Settle: read `net.local.dgram.maxdgram` on pfSense 2.8.1 and send a 3 KiB report. |
| 14 | supported | suspicion | `pfb_dns_proxy.py:277-280` vs `pfb_unbound.py:3903-3915` | The proxy drops an observer report whose `client` is not an IP address literal; the module in Unbound takes whatever string pythonmod gives (`_client_ip_from_qstate`) and logs. | pythonmod renders `query_reply.addr` in a form `ipaddress.ip_address` rejects. | The block is not logged in proxy mode. | I did not read Unbound's `interface.i` for the exact string form; assumed plain `inet_ntop` output, in which case this cannot happen. |

## 2. Inventory

Families and where each is enumerated:

- **F1 client transports** UDP, TCP, DoT: `serve_listeners` (`pfb_dns_proxy.py:470-485`), `_tcp_client` (`:515-554`), `_UdpServer` (`:557-588`), docstring `:1-52`, constants `:85-91`, `proxyv2.header(tcp=...)`, launcher `pfblockerng.inc:4037-4061`, test fixtures `test_connection_limits.py:73`, `test_integration_unbound.py:452`.
- **F2 upstream legs** `_forward_udp` (`:613-629`), `_TcpUpstream` (`:632-664`).
- **F3 forward call sites in `resolve`**: opcode (`:337-338`), no-module (`:347-352`), module (`:359-374`), chase (`:399-401`).
- **F4 listeners** plain (UDP+TCP) and DoT: `bind`/`bind_all` (`:204-239`), `serve` (`:723-744`).
- **F5 modes** module / no-module: `resolve`, `serve` (`:736`, `:745`), launcher.
- **F6 inplace callbacks** reply, reply_cache, reply_local, reply_servfail, query_response: `unbound_shim.py:103-107`, `pfb_unbound.py:1558-1580`.
- **F7 Unbound python modules** `pfb_unbound.py` (in the proxy) and `pfb_upstream_observer.py` (in Unbound); report format sender/receiver.
- **F8 address families** IPv4 / IPv6: `bind` (`:210`), `proxy_endpoints`, `proxyv2.header`, `parse_hostport`, launcher loopback list.
- **F9 CLI options**: `parse_args` (`:670-693`), docstring `:9-19`.
- **F10 proxy-built replies** `_error`, `_answer`, relay (`:250-260`, `:406-418`).
- **F11 rate-limited log lines**: UDP overload, TCP overload, malformed report, no-reply warning, bind warning.

Grid F1 (jobs x members). `2nd` marks rows given the second look.

| Job | UDP | TCP | DoT | Verdict |
|---|---|---|---|---|
| Cap | `:567` in-flight 512 | `:523` 128 | same handler, before handshake | holds: read; one shared `_clients` set. `2nd` |
| Over-cap action | drop | `_turn_away` closes | same, plain close before TLS | holds: `writer` is still the plain transport before `start_tls`. `2nd` (pre-walk's "likely defect": not a defect) |
| One line per burst, re-arm | `:568-570`, `:587-588` | `:508-512`, `:553-554` | shared | candidate 5 |
| Idle / read timeout | n/a (one datagram) | `:539-540` | same lines, after handshake | holds |
| Handshake deadline | n/a | n/a | `:536` 10 s | holds; failure is an `OSError` subclass, caught at `:547`, `finally` frees the slot. `2nd` |
| Client never reads | n/a | `:546` then `close()` | `:546` then TLS shutdown (30 s abort) | candidate 1 |
| Peer gone before handler | n/a | `:526-529` | same | holds |
| Real client to Unbound | `:578-581` `tcp=False` | `:530-531` `tcp=True` | same as TCP, TLS peer | holds: same `proxy_endpoints`. `2nd` |
| Client address to module | `src[0]` `:582` | `src[0]` `:543` | same | holds; module reads no transport flag (grep of `pfb_unbound.py`: no `is_tcp`) |
| Header checks, FORMERR, drop of responses | `resolve` | `resolve` | `resolve` | holds: one function. Zero-length TCP frame gives `b""`, dropped like a short datagram |
| Reply size / truncation | none | 16-bit frame | 16-bit frame | candidates 7, 9 |
| Unexpected exception | `_task_done` | asyncio logger | asyncio logger | candidate 9 |
| Shutdown | cancelled and awaited | closed, not awaited | same as TCP | candidate 8 |
| Documented | `:48-50` | `:48-50` | `:41-50` | holds for caps and handshake; the 30 s idle timeout is not in the "Limits" paragraph (minor, not filed) |
| Tested | yes | yes | mostly | candidate 11 |

Grid F2.

| Job | `_forward_udp` | `_TcpUpstream` | Verdict |
|---|---|---|---|
| PROXYv2 header | per datagram `:624` | once per connection `:650` | holds |
| Timeout | one `wait_for` | per stage, no drain timeout | candidate 3 |
| Retry | none | once, on any failure of a reused connection | candidate 3 |
| Reply matched to query | id check `:605` | none | holds: one request at a time per connection, and every failure closes the connection before the next query. `2nd` |
| Socket failure | `:621-622`, `:626` | `:655` | holds |
| Close | `:629` | `:550` via handler `finally` | holds |
| Tested | silence, wrong id, EMFILE | closed-while-idle only | candidate 11a |

Other rows.

| Row | Obligation(s) | Verdict |
|---|---|---|
| F3 opcode site | 2, 4 | candidate 2 |
| F3 no-module site | 2 | holds for silence (SERVFAIL + warning); reply not parsed: candidate 12 |
| F3 module site | 2 | holds; per-query warning: candidate 4 |
| F3 chase site | 2 | silence means "no address", by stated design (`:390-391`); TC/size: candidate 7. `2nd` |
| F4 plain vs DoT bind errors | 2, 3 | holds: both through `bind_all`; "no plain address" exits, "no DoT address" does not, as documented (`:37-39`). `2nd` |
| F4 TCP vs UDP socket of one listener | 2 | candidate 6 |
| F4 created before privilege drop | 3 | holds: sockets and TLS context before `drop_privileges` (`:724-735`); observer socket after, on purpose (owned by the dropped user) |
| F4 teardown | 2 | holds: DoT servers are in the same `_servers` list (`:480`, `:488`) |
| F5 caps, timeouts, `--user`, DoT | 2, 3 | holds: same `Frontend` code; `assumed` only in that no test pins DoT limits without a module (11g) |
| F5 enumerated by the launcher | 1 | candidate 12 |
| F6 reply, reply_servfail | 2 | holds: fired from `_send` (`:411-413`) on every module-mode reply |
| F6 reply_cache, reply_local | 1, 2 | registered, never fired: stated in `unbound_shim.py:7-10`; Unbound's cache hits reach the module as ordinary MODDONE replies. Not filed |
| F6 query_response | 2 | holds: fired from the observer report |
| F7 report limits | 4 | candidate 13 |
| F7 client string | 4 | candidate 14, `assumed` |
| F7 socket name | 1 | holds: same literal, pinned by `test_upstream_observer.py:165` |
| F7 which client is reported | 4 | holds: first `reply_list` entry, as the module does inside Unbound. `assumed`: that pythonmod's `addr` is the PROXYv2 client, not 127.0.0.1 (not read in Unbound's source; the PR body reports a live run that shows the real client) |
| F8 `bind` family choice | 2 | holds by reading; untested (11d) |
| F8 `proxy_endpoints` | 4 | holds: mapped, scoped and mixed-family cases read and pinned (`test_frontend_e2e.py:336`) |
| F8 upstream always IPv4 | 4 | holds: PROXYv2 carries INET6 addresses over an IPv4 connection |
| F9 options | 2 | candidate 10 |
| F10 `_error`, `_answer`, relay | 4 | holds for id, RD/CD copy, EDNS echo; relay keeps Unbound's bytes. `2nd` |
| F11 log lines | 2 | candidates 4, 5 |
| `pfsense_dot` tlsport default | 4 | holds against `is_port(...) ? ... : 853` in pfSense `unbound.inc`. `assumed`: quoted from memory |
| `dnswire.parse` errors on every path | 3 | holds: `parse` raises only `WireError`; the client query is caught at `:343`, upstream replies inside `try` at `:357-379` |

## 3. Outside my lens

- A listen address that is not bindable at start (DHCP not yet up, IPv6 still tentative) is skipped for the whole run; nothing retries until the next apply.
- Without `--user` the observer socket is root-owned 0600, so an Unbound that dropped to `unbound` cannot report; the proxy logs nothing about it.
- `_tcp_client` builds the PROXYv2 header (`:530-531`) before its `try`, so an exception there would leave the writer unclosed; I found no input that makes it raise.

## Not checked

- The PHP, rc and UI side beyond `pfb_dns_proxy_listen()` and `pfb_dns_proxy_service()`.
- Unbound's own source (PROXYv2 handling, pythonmod address rendering) and pfSense's `unbound.inc`: verdicts that depend on them are marked `assumed`.
- `StreamWriter.start_tls` behaviour on the exact Python that pfSense ships (3.11.x); read from memory of the 3.11+ implementation.
- `tests/dns_proxy/test_safesearch.py`, `test_unbound_shim.py`, `test_dnswire.py`, `test_privilege_drop.py` and `test_upstream_observer.py` were read by test name and parametrisation only, not line by line.
- No project test was run.
