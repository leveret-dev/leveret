# Run B, lens `test-honesty`: pfBlockerNG#3517 (Python part), head 8ce115ea

Paths: `P` = `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py`, `S` = `.../dns_proxy/unbound_shim.py`,
`O` = `.../dns_proxy/pfb_upstream_observer.py`, `D` = `.../dns_proxy/pfsense_dot.py`, `W` = `.../dns_proxy/dnswire.py`,
`T/` = `tests/dns_proxy/`.

Method: every file of the scope read whole, tests first, in reverse path order. Pre-walk subagent ran and its list
was used as a cross-check. Suspected gaps were then settled by mutation in a private copy (deleted afterwards): one
change to the product code at a time, then each of the 12 Docker-free test files run on its own
(`pytest tests/dns_proxy/<file> -q`), as root, Python 3.13. Baseline: all 12 green (488 tests). "SURVIVED" below means
all 12 files stayed green with the behaviour broken. The two Docker files (`test_integration_unbound.py`,
`test_unbound_clause_shape.py`) were read and not run, so a verdict that depends on them says so.

## 1. Candidates

| # | Reach | Confidence | Where | What is unpinned | Scenario | Consequence if it breaks | Reasoning |
|---|---|---|---|---|---|---|---|
| C1 | default | sure | `P:585-588` (`_UdpServer._handle` `finally`) | The UDP in-flight slot is given back when a query ends. | Replace `self.frontend.udp_inflight -= 1` with `pass`. SURVIVED. | The counter only grows. After 512 UDP queries in total the proxy drops every UDP query for good, with one log line. LAN DNS over UDP is dead until restart. | Both cap tests (`T/test_hostile.py:146`, `T/test_no_module.py:200`) send one burst and stop. Neither sends a query after the burst drained. `test_no_module.py:220` even asserts `udp_inflight == 1` only while the query is still in flight. |
| C2 | default | sure | `P:628-629` (`_forward_udp` `finally: transport.close()`) | The per-query upstream UDP socket is closed. | Replace the close with `pass`. SURVIVED. | One descriptor leaks per forwarded UDP query (the event loop keeps the transport registered, so it is not collected). The process runs out of descriptors and then answers SERVFAIL for everything. | No test counts descriptors or sockets. `T/test_hostile.py:179` simulates EMFILE but nothing checks that the proxy itself does not cause it. |
| C3 | default | sure | `P:549-550` (`_tcp_client` `finally: upstream.close()`) | The upstream TCP connection is closed when its client connection ends. | Remove the call. SURVIVED. | Connections to Unbound pile up until collected (or until Unbound's idle timeout). Under TCP/DoT load Unbound reaches its incoming TCP limit and refuses the proxy. | `FakeProxyUpstream` records headers only. No test asserts that the upstream side sees EOF after the client leaves. |
| C4 | supported | sure | `P:647-658` (`_TcpUpstream.__call__`) | The timeouts on the upstream TCP connect and reads, and "a fresh connection gets no second try". | (a) read without `wait_for`; (b) connect without `wait_for`; (c) remove `if not reused: return None`. All three SURVIVED. | A TCP or DoT client whose query Unbound never answers waits for ever instead of getting SERVFAIL after `--timeout`, and holds one of the 128 slots. With (c) a dead Unbound costs each TCP query two timeouts. | `FakeProxyUpstream(silent=True)` is silent on UDP only (`T/frontend_helpers.py:231`). No test has a TCP upstream that accepts and says nothing. `T/test_hostile.py:279` covers only the reused-connection retry. |
| C5 | supported | sure | `P:210` (`bind`), `P:526-530`, `P:578` | Serving on an IPv6 address at all. | `family = socket.AF_INET`. SURVIVED. | Every IPv6 `--listen` address (the usage line itself shows `--listen ::1`) is logged "cannot listen" and skipped. IPv6 clients get no DNS, and nothing in the suite notices. | No test binds an IPv6 address. IPv6 exists only in pure functions (`proxy_endpoints`, `proxyv2.header`) and in `parse_args`. So the 4-tuple slicing `addr[:2]` / `peer[:2]` and the IPv6 PROXYv2 header over a real socket are untested too. |
| C6 | supported | sure | `P:733` (`bind_all(listen, dot.port, udp=False)`) | The DoT port serves TLS only. | `udp=True`. SURVIVED. | Plain-text DNS is answered over UDP on port 853 on every listen address, a service nobody configured. | `T/test_listen_errors.py:152` asserts `len(bound) == 3` and `T/test_privilege_drop.py:106` records `("bind", host)` without the `udp` argument. Neither looks at what is bound on the TLS port. |
| C7 | supported | sure | `O:51` (`_sock.setblocking(False)`) | Purpose property of the observer: "an answer is never delayed" (`O:20`). | Remove the line. SURVIVED. | When the proxy stops reading its socket (busy, stopped, blocked) and the queue fills, Unbound's worker blocks in `sendto` on each upstream response. Resolution stalls for all clients, in the mode the feature is meant to leave untouched. | `T/test_upstream_observer.py:122` covers "no socket" and "stale socket", which fail at once in blocking mode too. No test has a bound receiver that does not read. Obligation 2: the property the design promises has no test. |
| C8 | supported | sure | `O:93-98` | (a) the warning is given once, not per response; (b) a lost report is silent. | (a) `if True:` instead of `if not _warned`; (b) delete the `except OSError: pass` clause. Both SURVIVED. | (a) one warning per upstream response floods Unbound's log. (b) a proxy that is merely down produces the "cannot report" warning and uses up the once-only flag, so a real fault is never reported later. | `T/test_upstream_observer.py:134` calls the callback once, so `len(warned) == 1` cannot tell once from always. `:122` asserts only the return value; with the `OSError` clause gone the generic `except Exception` still returns True (obligation 4: it passes for another reason than it names). |
| C9 | supported | sure | `O:85` (`... if reply_list is not None else ""`) | A response for a query with no waiting client is still reported. | Drop the conditional. SURVIVED. | Upstream blocks seen on prefetch or other client-less fetches are not logged, and the one allowed warning is spent. | The proxy end is tested with `client=""` (`T/test_upstream_observer.py:222`), the observer end never gets `reply_list = None`. |
| C10 | supported | sure | `P:741`, `P:678`, `P:302`, `P:725` | `--timeout` reaches the Frontend; its default of 5 s; the default listen address. | `Frontend(module, upstream)` without `args.timeout`; `default=9.0` (both defaults); `args.listen or ["0.0.0.0"]`. All SURVIVED. | `--timeout` silently has no effect, or the wait before SERVFAIL changes. A default listen of the wildcard would expose the proxy on every interface when started without `--listen`. | `T/test_frontend_e2e.py:392` pins `listen is None`, port, upstream and module dir, not `timeout`. Every `serve()`/`main()` test passes `--listen`. Tests that need a short timeout build `Frontend` directly. |
| C11 | default | sure | `P:250-260` (`_error`, `_answer`) | Header bits and EDNS of replies the proxy builds: RA on errors, EDNS echo on errors, CD copied, AA carried from the module's message. | Drop RA from `_error`; drop `additional=_edns_for(query)` from `_error`; drop CD from `_answer`; drop the AA term from `_answer`. All four SURVIVED. | SERVFAIL/FORMERR/NXDOMAIN without RA (stub resolvers may treat the server as non-recursive), an EDNS client gets an error with no OPT (RFC 6891), a validating client loses CD, an authoritative block answer loses AA. | Error tests assert `QR`, `RD` and rcode only (`T/test_hostile.py:112`, `T/test_frontend_e2e.py:211,233`). EDNS echo is asserted for a block answer only (`T/test_frontend_e2e.py:101`). AA is asserted on the shim object (`T/test_unbound_shim.py:262`), never on bytes sent to a client. No query in the suite sets CD. |
| C12 | default | sure | `P:368` (`base_rcode`) | NXDOMAIN from Unbound stays in the message flags and is not the module's `return_rcode`. | `base_rcode = reply.rcode`. SURVIVED. (The opposite break, `base_rcode = 0`, is caught by the REFUSED test.) | The module's MODDONE pass and its reply callback see `return_rcode = 3` for every natural NXDOMAIN, so reply logging and any NXDOMAIN-dependent branch differ from behaviour inside Unbound. | No Docker-free test sends a name that does not exist through the module path. The Docker test `test_unbound_hides...` asserts only the relayed bytes, which are the same either way. |
| C13 | default | sure | `P:130-135` (`shutdown`) | `module.deinit()` is called on shutdown. | Replace the call with `pass`. SURVIVED. | The module's watcher threads, queues, database handles and MaxMind reader are never stopped or flushed at exit. Queued log or database writes can be lost on every stop or restart. | `T/test_frontend_e2e.py:352,470` assert the stderr restore and the `sys.modules` restore, both done by the `finally`. Nothing observes an effect of `deinit`. |
| C14 | supported | sure | `P:123-126` (`boot`), `P:737-740` (`serve`) | Cleanup when start-up fails: shim uninstalled and stderr restored after a failed `init_standard()`, bound sockets closed. | Remove the cleanup lines in each. Both SURVIVED. | A boot failure's traceback goes to the module's logger-backed stderr (no `flush`), so the operator sees nothing on the real stderr. No test makes `init_standard()` return False or raise, so that whole path (`RuntimeError("pfb_unbound.init_standard() failed")`, exit status, message) is unexercised. | grep finds no test for "init_standard() failed". `T/test_unbound_shim.py:346` covers a failing import in `install()` only. |
| C15 | default | sure | `S:209`, `S:217-227` (`_build_rrsets`) | Records of one owner and type form one rrset; owner compared case-insensitively; `rep.ttl` is the minimum. | `if True:` (never group); `owner = rr.name`; `max(...)`. All three SURVIVED. | The module reads `an_numrrsets`, `data.count` and `rr_data[j]` (`pfb_unbound.py:3529-3545`, `7263`, `7545`). An ordinary answer with several A records, or a 0x20 mixed-case owner, reaches it in a shape Unbound never produces: wrong address in `dns_reply.log`, CNAME validation walking different sets. | Every zone in the tests has one address per name. `T/test_unbound_shim.py:294` has two owners with one record each. |
| C16 | default | sure | `P:89-90` | The default caps: 512 UDP queries in flight, 128 TCP/DoT clients. | `MAX_UDP_INFLIGHT = 5`; `MAX_TCP_CLIENTS = 12`. Both SURVIVED. | A wrong default ships: an ordinary LAN is dropped or turned away at a handful of concurrent queries, or the cap is effectively gone. | The suite pins the two timeouts explicitly "because nothing else pins this value" (`T/test_connection_limits.py:245,356`) but not these two. Every cap test passes its own small cap. Same for `MAX_REPORT_OPTIONS`, `MAX_REPORT_OPTION_HEX`, `MAX_REPORT_QNAME`, used symbolically. |
| C17 | supported | sure | `P:587-588` | A new UDP flood after the queue drained is logged again. | Replace `udp_overloaded = False` with `pass`. SURVIVED. | Only the first flood in the life of the process is logged; later drops are invisible. | TCP has `T/test_connection_limits.py:221`; UDP has no counterpart. (Also the pre-walk's first row.) |
| C18 | supported | sure | `P:220-222` (`bind`) | Sockets already opened for an address are closed when the rest of the bind fails. | Remove the close loop. SURVIVED. | TCP binds, UDP on the same port does not: the address is logged as skipped, yet a listening TCP socket stays open and never served. TCP clients connect and hang instead of being refused. | `T/test_listen_errors.py` makes only the TCP bind fail (the occupant is a TCP server, or the address is absent), so `opened` is always empty on failure. |
| C19 | default | likely | `P:582`, `P:543` | The module is told the real client address on the socket paths. | `resolve(data, dst[0], ...)` and `resolve(wire, dst[0], ...)`. Both SURVIVED in the 12 Docker-free files. | Group Policy bypass, per-client logging and `python_control`'s localhost check all run against the listening address instead of the client. | Pinned only by the Docker tests (`T/test_integration_unbound.py:312`, `:481`), which I did not run. If Docker is absent those fail rather than skip, so the pin holds in CI; a developer without Docker has none. The unit assertion `"127.0.0.1" not in row` (`T/test_frontend_e2e.py:173`) cannot fail: `resolve()` is handed the client as an argument there and never sees the proxy's address (obligation 3). Settle by running the Docker file with the mutation. |
| C20 | default | sure | `P:378`, `P:468` | Failures are logged: the traceback of a module exception, and a query task that died. | Remove each `log_err`. Both SURVIVED. | The client gets SERVFAIL or no answer and the log holds nothing to say why. | `T/test_frontend_e2e.py:255` asserts the rcode only. No test greps for "query task failed". |
| C21 | hostile | sure | `P:540` | The idle timeout on the body of a TCP query. | `wire = await reader.readexactly(size)` without `wait_for`. SURVIVED. | A client that sends the two length bytes and nothing more holds its slot for ever. 128 such connections shut out TCP and DoT. | `T/test_connection_limits.py:250` covers a client that sends nothing at all, which the first `readexactly(2)` timeout handles. |
| C22 | default | likely | `tests/skip-allowlist.txt:80-81`, `T/test_privilege_drop.py:254` — **outside lens** | The allowlist names the two ids of `test_the_real_process_serves_as_the_named_user...` and not the two of `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir`, which carries the same `NEEDS_ROOT` skip. | CI runs `uv run pytest` as a non-root user, then `scripts/check_skip_allowlist.py` (`.github/workflows/test.yml:158-168`). | "Only an id observed in a report but absent from this file fails the gate": two unlisted skips, so the pytest job should go red. If it is green, the checker is not seeing these ids. | `grep -c without_a_module_serves_as_the_named_user tests/skip-allowlist.txt` gives 0. Not run. Settle by running the checker on a non-root JUnit report. |
| C23 | hostile | suspicion | `P:447-448` — **outside lens** | `sock.bind(path)` then `os.chmod(path, 0o600)`. | Between the two calls the socket has the umask's permissions. | Another local user could send forged reports (fake upstream-block log rows) in that window. | `T/test_upstream_observer.py:327` asserts the final mode only. Not probed further. |
| C24 | — | sure | closing row | Gaps with no user-visible defect I can name, one line each (all SURVIVED unless marked "read only"). | | | See list below. |

Closing row C24:
- `P:339`: only `arcount` needs to be in the sum for `T/test_hostile.py:116` to pass (`arcount > MAX_QUERY_RRS` SURVIVED); `dnswire.parse` bounds the cost anyway.
- `P:337`: opcode mask `0x7` SURVIVED (the one test uses opcode 4).
- `P:398`, `P:402`: the chase's `qclass` and the combined message's flags (SURVIVED).
- `P:354`: `query.flags` given to the qstate (SURVIVED; the module does not read it).
- `P:490-503`, `P:756`: `stop()` closing client writers and cancelling tasks, and the SIGINT handler (SURVIVED).
- `P:608-610`: `error_received` (fast SERVFAIL when Unbound's port is closed) SURVIVED; the timeout gives the same reply later.
- `S:256`: CD cleared in `from_message` (SURVIVED). `S:481`: `callbacks.clear()` in `uninstall()` (SURVIVED).
- `S:50-51`: only QR, AA and RA of `_PKT_WIRE` are asserted (read only).
- `W:77`: `_MAX_HOPS` 150 SURVIVED (tests use 100 and 200).
- `D:40`: whitespace removed from base64 before decoding (SURVIVED; matters only for a line-wrapped `<crt>`).
- `P:275`: empty `qname`, and `P:283` an option that is a JSON object, have no row in `MALFORMED` (read only).
- `P:690-692`: a bad `--upstream` ending in `parser.error` (read only).
- `O:52-56`, `O:60-63`: socket-creation failure, registration failure and `deinit` in the observer (read only).
- `P:750`: the `(DoT)` marker is asserted absent, never present (read only).
- `T/test_frontend_e2e.py:173`: vacuous absence assertion, see C19.

## 2. Inventory and verdicts

Obligations: O1 breaking it turns a test red; O2 purpose asserted; O3 assertions can fail; O4 passes for the reason
named. "holds" = I read the test and the code; "M" = also confirmed by a killed mutation.

### Purposes (O2)

| Property | Test | Verdict |
|---|---|---|
| DNSBL decisions are made in the proxy and never reach Unbound | `test_frontend_e2e.py:65` (`unbound.queries == []`), `test_integration_unbound.py:254` | holds |
| Unbound sees the real client through PROXYv2 | `test_proxyv2.py` byte vectors; header equality in `test_frontend_e2e.py:402`; Docker log lines | holds (Docker part assumed, not run) |
| Shipped `pfb_unbound.py` runs unchanged | `conftest.py:23` symlinks the shipped file | holds |
| Each client gets its own verdict under concurrency | `test_integration_unbound.py:453` | assumed (Docker, not run) |
| Upstream blocks still logged | `test_upstream_observer.py`, `test_integration_unbound.py:570` | holds for the proxy end; Docker part assumed |
| The observer never delays or changes an answer | pass-through `:157`; no test for "never delays" | **fails: C7** |
| Hostile packets cost bounded time | `test_hostile.py:89-124` (time bound plus 12-byte reply) | holds |
| Bounded connections and descriptors | caps tested; release of what a query holds is not | **fails: C1, C2, C3, C21** |
| Root is dropped before the module boots | `test_privilege_drop.py:48` (order), `:206` (real drop, ran as root here) | holds; skips when not root (C22) |
| Caches remember nothing | `test_unbound_shim.py:111` | holds |
| DoT failure leaves plain DNS serving | `test_listen_errors.py:180`, `test_dot.py:300` | holds |

### `pfb_dns_proxy.py`

| Behaviour | Pinned by | Verdict |
|---|---|---|
| `ensure_stderr_sink` both branches; `boot` calls it | `test_frontend_e2e.py:367`; removing the call killed by `test_privilege_drop`, `test_dot` | holds (M) |
| `boot` failure cleanup | none | C14 |
| `shutdown`: uninstall, stderr restored | `test_frontend_e2e.py:352,470` | holds |
| `shutdown`: `deinit` | none | C13 |
| `lookup_user`, `drop_privileges` order, values, messages | `test_privilege_drop.py:48,120,143` | holds |
| `proxy_endpoints`, `_unmapped` | `test_frontend_e2e.py:336` | holds |
| `parse_hostport` | `test_frontend_e2e.py:384` | holds; `":53"` and port 0 unasserted (trivial) |
| `bind`: UDP on TCP's port; reason text | port-0 tests; `test_listen_errors.py:106` | holds |
| `bind`: address family | none | C5 |
| `bind`: close on partial failure | none | C18 |
| `bind_all`: skip and warn | `test_listen_errors.py` | holds |
| `_edns_for` DO bit | `test_safesearch.py:168` | holds (M: chase without EDNS killed) |
| `_error` / `_answer` flags and EDNS | partial | C11 |
| `_upstream_report` validation | `MALFORMED` table, at-cap tests | holds, two small rows in C24 |
| `resolve`: short packet, QR, opcode, qdcount, RR cap, parse error | `test_frontend_e2e.py:192-224`, `test_hostile.py:101-132` | holds; C24 for mask and count sum |
| `resolve` without a module | `test_no_module.py:73-117` | holds |
| `resolve`: silence means warning plus SERVFAIL | `test_hostile.py:179` | holds (M) |
| `resolve`: error rcode becomes `return_rcode` | `test_frontend_e2e.py:236` | holds (M) |
| `resolve`: NXDOMAIN stays in flags | none Docker-free | C12 |
| `resolve`: relay only when the module changed nothing | `test_frontend_e2e.py:139,149,176,285` | holds |
| `resolve`: exception or non-FINISHED means SERVFAIL | `:248-308` | holds; the log line is C20 |
| `_chase_cname` guards, single chase, EDNS, id, client header | `test_safesearch.py` | holds; qclass and flags in C24 |
| `_send`: callback kind, `rep`, bare error, relay | `test_frontend_e2e.py:111,285,302,311` | holds (M: `rep=None` killed) |
| `relay_upstream_response` warns once | `test_upstream_observer.py:293` | holds |
| `serve_observer`: mode, stale socket, non-socket, removal | `:327-370`, `:415` | holds (M: chmod removal killed) |
| `_task_done` log | none | C20 |
| `stop` | observer removal only | C24 |
| `_turn_away`, cap `>=`, slot release, burst line | `test_connection_limits.py:188-242` | holds |
| `_tcp_client`: peer gone, handshake after the cap and holding a slot, deadlines, drain timeout | `:300-378`, `test_hostile.py:209` | holds |
| `_tcp_client`: body-read timeout | none | C21 |
| `_tcp_client`: upstream closed | none | C3 |
| `_tcp_client` / `_handle`: client address to the module | Docker only | C19 |
| `_UdpServer` cap and one line | `test_hostile.py:146` | holds |
| `_UdpServer` release and re-log | none | C1, C17 |
| `_ReplyCatcher` id match | `test_hostile.py:374-395` | holds |
| `_forward_udp`: EMFILE, timeout | `test_hostile.py:179`, `test_frontend_e2e.py:456` | holds |
| `_forward_udp`: close | none | C2 |
| `_TcpUpstream`: lazy open, header once, reuse, one retry | `test_frontend_e2e.py:433`, `test_hostile.py:279` | holds |
| `_TcpUpstream`: timeouts, no retry when fresh | none | C4 |
| `parse_args` defaults | `test_frontend_e2e.py:392`, `test_dot.py:293`, others | holds except timeout (C10) |
| `serve`: order, no address bound, DoT per address, observer only with a module, ready list, SIGTERM | `test_privilege_drop.py:48`, `test_listen_errors.py`, `test_no_module.py:276`, `test_dot.py:216` | holds |
| `serve`: `--timeout`, default listen, DoT without UDP, cleanup | none | C10, C6, C14 |
| Default caps | none | C16 |

### `unbound_shim.py`

| Behaviour | Pinned by | Verdict |
|---|---|---|
| Injected names and constant values | `test_unbound_shim.py:56,62` | holds against the repository's own stub, which is what the test names; values against real Unbound are assumed |
| Log functions, registrars, cache no-ops | `:72-120` | holds |
| `query_info`, `module_qstate`, `ExtState`, `EdnsOpt` | `:184-216` | holds |
| `_build_rrsets`: OPT dropped, RRSIG attached, rdata layout | `:222-303` | holds (M: RRSIG change killed) |
| `_build_rrsets`: grouping, case, minimum TTL | none | C15 |
| `DnsMsg.from_message` fallback and EDNS removal | `:265,288`, `test_frontend_e2e.py:236` | holds; CD in C24 |
| `DNSMessage.set_return_msg` | `:222-262,306` | holds |
| `fire_*` callbacks | `:123-181` | holds |
| `install` / `uninstall` | `:318,346` | holds; `callbacks.clear()` in C24 |

### `pfb_upstream_observer.py`

| Behaviour | Pinned by | Verdict |
|---|---|---|
| Registers one callback only | `test_upstream_observer.py:96` | holds |
| Report shape | `:102` | holds |
| Pass-through `operate` | `:157` | holds |
| Socket name agrees with the proxy | `:165` | holds |
| Returns True when the proxy is absent | `:122` | holds for the return value; silence is C8 |
| Non-blocking send | none | C7 |
| Warn once | called once only | C8 |
| No client on the query | none | C9 |

### `pfsense_dot.py`, `proxyv2.py`, `dnswire.py`

| Behaviour | Pinned by | Verdict |
|---|---|---|
| `read_settings`: port fallback, chain order, loops, every error message | `test_dot.py:59-146` | holds |
| `server_context`: TLS 1.2 floor, private files removed, load errors, passphrase refused | `test_dot.py:152-210,300` | holds |
| `proxyv2.header` | hand-computed vectors, all four combinations | holds |
| `dnswire` parse and encode, pointer rules, limits, text records | `test_dnswire.py`, `test_hostile.py:89-99,320` | holds; hop limit boundary in C24 |

### Test files (O3, O4)

Read each assertion of absence for whether its setup allows the opposite. Found: `test_frontend_e2e.py:173` cannot
fail (C19); `test_upstream_observer.py:122` and `:134` pass for another reason than named (C8). The others I checked
hold, among them: the sentinel in `:209`, the non-forwarding gate in `:216` against its forwarding sibling, the
"no handshake bytes" check in `test_connection_limits.py:316`, the traceback predicate with its own two tests
(`:422`, `:441`), and the "never reaches Unbound" checks, which use a recording fake wired into the path.

## 3. Outside my lens, and not checked

Outside my lens:
- `S:70`: `sec_status_secure = 4`; real Unbound has `sec_status_secure_sentinel_fail` at 4 and `secure` at 5 (from memory, not looked up). The test compares only with the repository's own stub.
- `P:213-219`: `create_server` sets IPv6-only on the TCP socket, the UDP socket is left at the platform default, so `--listen ::` can differ between TCP and UDP on Linux.
- A run of the suite left an untracked `pfb_py_control.applied` in the root of my copy: some test writes into the checkout. I did not find which.
- `test_listen_errors.py` failed once (first test, 0.16 s) while six files ran in parallel, and passed in three reruns. The project default is `-n auto`.

Not checked:
- `test_integration_unbound.py` and `test_unbound_clause_shape.py` were not run. Verdicts that rest on them are marked.
- No mutation was run against test helpers, `pfsense_dot.py` beyond one, `proxyv2.py` or `dnswire.py` beyond one; those verdicts come from reading.
- Behaviour on FreeBSD (the real runtime), in particular whether a full Unix datagram queue blocks the sender there (C7).
- Whether CI really runs `tests/dns_proxy` with Docker available, beyond `testpaths = ["tests"]` and `uv run pytest` in `.github/workflows/test.yml`.
