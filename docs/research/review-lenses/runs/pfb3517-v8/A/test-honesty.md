# Focused review: lens `test-honesty`, run A

Target: pfBlockerNG/pfBlockerNG#3517 at `8ce115ea`, Python part (`src/usr/local/pkg/pfblockerng/dns_proxy/`, `tests/dns_proxy/`).

Method notes:

- Pre-walk subagent ran and wrote `out8/A/prewalk-test-honesty.md` (38 entries). Used as a cross-check only.
- Every in-scope source file and every test file was read whole, except lines 1-149 of `test_integration_unbound.py`
  (Docker setup and configuration text), which were only searched.
- Mutations were run in a private copy (deleted afterwards), one test file per pytest run, against the 12 non-Docker
  test files. Baseline: 469 passed. The Docker files (`test_integration_unbound.py`,
  `test_unbound_clause_shape.py`) were not run, so "survived" means "survived every non-Docker test"; where a Docker
  test could plausibly pin the behaviour, the row says so.
- "Mn" below names a mutation; "survived" means every relevant test file still passed with the behaviour broken.
- Paths: `P` = `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py`, `O` = `.../pfb_upstream_observer.py`,
  `S` = `.../unbound_shim.py`, `W` = `.../dnswire.py`, `D` = `.../pfsense_dot.py`, `T/` = `tests/dns_proxy/`.

## 1. Candidates

| # | Reach | Confidence | Where | What is unpinned, scenario, consequence, reasoning |
|---|-------|-----------|-------|-----------------------------------------------------|
| 1 | default | sure | `P:585-586` (`udp_inflight -= 1`); tests `T/test_hostile.py:146`, `T/test_no_module.py:200` | **Release of a UDP in-flight slot.** M1 (decrement removed) survived. Both cap tests send one burst and stop: `test_hostile.py:146` asserts 4 forwarded and 4 answered, `test_no_module.py:200` asserts `udp_inflight == 1` while the query is still in flight. No test sends a query after earlier ones finished with a small cap. Defect that could ship: slots leak, and after 512 UDP queries the proxy drops every UDP query for good with one log line; LAN DNS is down until restart. |
| 2 | supported | sure | `P:587-588`; `P:567-571` | **UDP overload warning re-arms after the flood drains.** M2 (`udp_overloaded` never reset) survived. The TCP twin has a test (`T/test_connection_limits.py:221`); UDP has none. Defect: only the first flood in the process lifetime is ever logged; later drops are silent. |
| 3 | default | sure | `P:89-90`, `P:303-304`, `P:741` | **Default caps 512 (UDP) and 128 (TCP/DoT).** M55 (`MAX_UDP_INFLIGHT = 5`) and M56 (`MAX_TCP_CLIENTS = 1`) survived. Every cap test passes its own small cap; `serve()` never passes one, so the defaults are what production runs. The two timeouts have dedicated value tests (`T/test_connection_limits.py:245`, `:356`); the caps do not. Defect: a changed default ships and the second concurrent TCP or DoT client is closed at accept, or UDP drops under ordinary load. |
| 4 | default | sure | `P:647-654` (`_TcpUpstream.__call__`); `T/frontend_helpers.py:231` | **Timeout on the TCP hop to Unbound.** M13 (no timeout on the two reads) and M13b (no timeout on connect) survived. `FakeProxyUpstream(silent=True)` silences UDP only; no test has an Unbound that accepts TCP and does not answer. The documented "silence is a SERVFAIL" is proven for UDP alone (`T/test_frontend_e2e.py:456`). Defect: when Unbound stalls, each TCP and DoT client waits forever and holds one of the 128 slots, so the TCP side fills and stops accepting. |
| 5 | supported | sure | `P:678`, `P:741` | **`--timeout` reaches the frontend, and its default is 5 s.** M14 (`args.timeout` not passed) and M57 (default 500) survived. Tests that go through `serve()` or the real process use an upstream that answers or a closed port (immediate ICMP error), so the timeout value never decides anything. `test_cli_defaults_match_the_documented_contract` (`T/test_frontend_e2e.py:392`) lists four options and omits `timeout`. Defect: the operator's `--timeout` is ignored, or clients wait minutes for a SERVFAIL. |
| 6 | supported | sure | `P:608-610` (`_ReplyCatcher.error_received`) | **Fast failure when Unbound's port is closed.** M15 (handler body removed) survived: tests with a dead upstream (`T/test_no_module.py:310`, `T/test_privilege_drop.py:254`) still get SERVFAIL, after the 5 s timeout instead of at once, inside the 10 s watchdog. Defect: while Unbound restarts, every UDP query holds its slot and socket for the full timeout; at ordinary rates the 512 slots fill and queries are dropped instead of answered SERVFAIL. |
| 7 | supported | sure | `P:210` (`bind`), `P:578`, `P:526-530` | **IPv6 listening.** M18 (`family = AF_INET` always) survived. No test binds, serves or queries an IPv6 address; `::1` appears only in argument parsing (`T/test_frontend_e2e.py:395`) and in pure-function tests of `proxy_endpoints` and `proxyv2.header`. The module docstring advertises `--listen ::1`. Unpinned with it: 4-tuple socket addresses sliced with `[:2]`, the INET6 PROXYv2 header on a real socket, scope ids from a real link-local peer. Defect: every IPv6 `--listen` address is skipped with "cannot listen" (or the proxy exits 1 when only IPv6 is given), and IPv6 clients lose DNS. |
| 8 | default | sure (RA, CD, OPT, AA); suspicion (DO bit) | `P:245-260` (`_edns_for`, `_error`, `_answer`); tests `T/test_frontend_e2e.py:95,208,227`, `T/test_hostile.py:106` | **Header bits and EDNS of the replies the proxy builds.** M3 (`_error` without RA and without the CD copy), M4 (`_error` never echoes an OPT) and M6 (`_answer` without AA and without the CD copy) survived. Error-reply tests assert id, rcode, QR and RD only. The single EDNS assertion on a built reply (`test_frontend_e2e.py:101`) checks that an OPT is present in a block answer, not its DO bit or size; DO is asserted only on the chase query sent to Unbound. No query in any test sets CD. Defect: SERVFAIL and FORMERR go out with RA clear and no OPT to an EDNS client (some stubs retry or downgrade), CD is not copied back, AA is lost from an authoritative block answer. To settle the DO suspicion: mutate `_edns_for` only on the reply path. |
| 9 | default | sure it is unpinned outside Docker; suspicion on consequence | `P:366-370` | **NXDOMAIN stays in the reply flags and is not the module's `return_rcode`.** M12 (NXDOMAIN treated like SERVFAIL/REFUSED) survived. The opposite direction is pinned (M12b killed by `test_refused_reply_without_a_question_section...`). No non-Docker test forwards a name that does not exist with the module booted and then looks at what the module logged or returned; `FakeUnbound` answers NXDOMAIN for unknown names but no test asks for one in module mode. Defect: the module's MODDONE pass and reply callback see rcode 3 as an error rcode, so its reply logging and counters for nonexistent names differ from what it does inside Unbound. To settle: read `inplace_cb_reply` and the MODDONE branch of `operate` for their use of `rcode`/`return_rcode`. |
| 10 | supported | sure | `O:51` (`_sock.setblocking(False)`); `T/test_upstream_observer.py:122` | **The observer never delays Unbound.** M8 (socket left blocking) survived. This is the property the script states for itself ("An answer is never delayed or changed: the send does not block"). The test covers a missing socket file and a stale one (both fail at once on a blocking socket too); none covers a proxy that is bound and not reading. Defect: when the proxy is stopped, stuck or slower than the upstream traffic and its receive queue fills, Unbound's worker blocks in `sendto` for every upstream response, so the Resolver stops answering for every client. |
| 11 | supported | sure | `O:95-98` (`_warned`) ; `T/test_upstream_observer.py:134` | **The observer warns once, not per response.** M9 (latch never set) survived: the test makes one failing call and asserts `len(warned) == 1`. Defect: a response the observer cannot describe produces one Unbound log line per upstream response, at query rate. |
| 12 | supported | sure | `O:83-85` (`reply_list is not None`) | **A response with no client.** M47 (guard removed) survived. The proxy side is tested with `client=""` (`T/test_upstream_observer.py:222`); the observer side is never given `reply_list = None`. Defect: for queries Unbound makes with no waiting client (prefetch, internal), the report is lost and replaced by the once-only warning, so those upstream blocks are never logged. |
| 13 | hostile / latent | sure | `P:275` (`0 < len(qname)`), `P:283` (`_is_u16(opt[0])`); `T/test_upstream_observer.py:259-260,268` | **Two report checks, and two assertions that cannot fail.** M10 (empty `qname` accepted) and M10b (option code not range-checked) survived. `MALFORMED` has no empty-qname case. Its cases "option code not a number" and "option code out of range" replace `opts` with a single bad option, which removes the EDE15 option that makes the base report an upstream block; `_upstream_blocks(...) == []` then holds whether or not the report is refused. The neighbouring over-cap cases were built to avoid exactly this (`_block_option_of_hex_size`, `_block_with_options`). Defect: a report with a non-numeric or oversized option code reaches the module; `int(o.code)` raises there and writes a stderr line per report instead of the single "malformed" warning. |
| 14 | hostile | sure | `P:546`; `T/test_hostile.py:209` | **A TCP client that never reads is dropped: the test passes for another reason.** M11 (the `drain()` line deleted) survived. The test sets `TCP_IDLE_TIMEOUT = 0.2`, which also bounds the next `readexactly(2)`; the client sends nothing more, so the read timeout closes the connection whether or not the write is ever drained. The test does fail when `drain()` is awaited without a timeout, so it pins "a drain has a deadline" and not "the reply is drained at all". Defect: with the drain gone, a client that keeps sending queries and never reads makes the proxy buffer replies without limit. |
| 15 | default | sure | `P:549-551` (`upstream.close()`) | **The Unbound connection of a client connection is closed when the client goes.** M67 (close removed) survived. Tests count upstream connections opened (`len(upstream.headers)`), never connections still open. Defect: one leaked descriptor and one held Unbound TCP slot per client connection that ever forwarded a query; Unbound's `incoming-num-tcp` and the proxy's descriptor table run out over time. |
| 16 | supported | sure | `P:121-126` (`boot`) | **A module whose `init_standard()` returns False stops the start.** M33 (return value ignored) survived. No test makes `init_standard` fail or raise, so the `RuntimeError`, the `shim.uninstall()` and the stderr restore on that path are all unexecuted. Defect: the proxy serves with a module that did not initialise (no lists loaded): names are not blocked, or every query is a SERVFAIL, with no exit for the supervisor to act on. |
| 17 | default | sure it is unpinned; likely consequence | `P:130-135` (`shutdown`) | **`module.deinit()` runs at shutdown.** M35 (call removed) survived. Tests assert that the shim is uninstalled and stderr restored, and that the real process exits 0 on SIGTERM; none observes `deinit`. Defect: the module's watcher threads and queues are not stopped or flushed on every proxy stop or restart, so buffered counters and log rows are lost. |
| 18 | default | sure it is unpinned; suspicion on consequence | `S:217-226` (`_build_rrsets`) | **RRs of one owner and type form one rrset.** M37 (every RR its own rrset) survived. Every fixture answer has one RR per owner and type, so `count` is always 1 and `an_numrrsets` equals the RR count either way. The module loops `range(d.count)` over `rr_data` (`pfb_unbound.py:3539`, `:7263`, `:7545`). Defect: for a name with several A or AAAA records the module is shown a different structure from Unbound's, so its reply log and CNAME checks act on the wrong counts. |
| 19 | default | sure it is unpinned; suspicion on consequence | `S:227` (`min(ttls)`) | **`rep.ttl` is the minimum TTL.** M38 (`max`) survived; the one assertion (`T/test_unbound_shim.py:230`) has a single RR. The module reads `rep.ttl` (`pfb_unbound.py:2750`). Defect: the TTL the module logs for a multi-record answer is wrong. |
| 20 | supported | sure | `P:220-222` (`bind` cleanup) | **A failed UDP bind closes the TCP socket already bound.** M45 (cleanup removed) survived. The occupant in every "port in use" test is a TCP listener (`socket.create_server`), so `create_server` fails first and `opened` is empty; the branch with something to close never runs. Defect: when only the UDP port is taken (another DNS daemon on UDP 53), the skipped address keeps a listening TCP socket nobody accepts from: clients connect and hang instead of being refused, and the log says the address was skipped. |
| 21 | supported | sure | `P:401` | **An unparseable chase reply is a SERVFAIL.** M36 (WireError swallowed, chase treated as empty) survived. The comment says "an unparseable reply is a SERVFAIL, as above"; only the first forward has that test (`T/test_frontend_e2e.py:248`). Defect: garbage from Unbound during a SafeSearch chase yields the module's baked address instead of an error. |
| 22 | hostile | sure it is unpinned | `P:399` (`secrets.randbits(16)`) | **The chase has a fresh random id.** M7 (id fixed at 0) survived; the test named "...the chase is a fresh recursive one" (`T/test_safesearch.py:144`) asserts flags, question and OPT, not the id. Defect: every chase carries id 0, and the UDP reply matcher (`P:605`) accepts any datagram with those two bytes. |
| 23 | default (CI) | likely | `P:149-157`; `T/test_privilege_drop.py:34,206,254`; `tests/skip-allowlist.txt:80-81` | **The real privilege drop is not exercised in CI.** The four real-process tests are `skipif(os.geteuid() != 0)` and the allowlist records the skip for a non-root run. What remains in CI is the call-order test with `os.setgroups/setgid/setuid` replaced by recorders and the user `root`. Nothing in CI proves the purpose stated in the file's own docstring: that the serving process has the target uid, gid and no supplementary groups, and that files `init_standard()` creates belong to that user. Defect: a drop that leaves a group, or a boot that still creates root-owned files in `/var/unbound`, ships green. To settle: confirm how CI runs pytest (the workflow shows `runs-on: ubuntu-latest`, no sudo around pytest). |
| 24 | default (CI) | suspicion | `tests/skip-allowlist.txt:80-81`; `T/test_privilege_drop.py:254` | **outside lens.** The allowlist names the two `...serves_as_the_named_user_and_its_files_belong_to_that_user` cases only; the two `...without_a_module_serves_as_the_named_user_and_needs_no_module_dir` cases carry the same `NEEDS_ROOT` skip and are not listed. If the skip gate (`scripts/check_skip_allowlist.py`) matches exact ids, a non-root CI run fails on two unlisted skips. To settle: read the checker's matching rule. |
| 25 | default (shared host) | suspicion | `T/test_listen_errors.py:37-41` (`busy_port`) | **outside lens.** Twice in about forty runs of this file, a different test in it failed under a mutation that cannot reach binding (`[port in use]` under M6, `...wherever_it_is_in_the_list` under M13b); both passed on rerun and six clean runs passed. The fixture picks a port that is busy on 127.0.0.2 and assumes the same number is free on 127.0.0.1 for both TCP and UDP. On a host with other loopback users that does not always hold. Not reproduced on unmodified code. |

Closing row: gaps for which I can name no defect a user would meet, one line each.

- `P:378`, `P:395`: the `log_err` on a module exception and on a restart without a planted CNAME is not asserted (M51 survived); the SERVFAIL is.
- `P:398`: the chase copies `planted.qinfo.qclass` (M58 survived; the only assertion expects the default class IN).
- `P:655-658`: a failed fresh upstream connection is not retried (M40 survived); the retry of a reused one is pinned (M39 killed).
- `P:490-491`, `P:500-503`: `stop()` closing client connections and cancelling tasks (M41, M42 survived); `asyncio.run` teardown hides both.
- `P:756`: SIGINT handling (M53 survived); SIGTERM is pinned by the real-process tests.
- `P:750`: the `(DoT)` marker in the "listening on" line is asserted only as absent (`T/test_dot.py:346`); M69 (marker never printed) survived.
- `D:101` with `T/test_dot.py:169`: `context.minimum_version == TLSv1_2` holds with the line deleted (M68 survived) because `PROTOCOL_TLS_SERVER` already defaults to TLS 1.2 on Python 3.10+. The assertion would still catch a lowered value; no test offers TLS 1.1 and expects refusal.
- `S:256`: CD cleared in `DnsMsg.from_message` (M5 survived).
- `S:223-224`: RRSIGs kept after the RRs when records interleave (M62 survived); Unbound does not send them interleaved.
- `S:481`: `uninstall()` clearing `callbacks` (M63 survived); the test file clears the registry itself in an autouse fixture.
- `W:255-260`: "fixed rdata field overruns rdata" and "rdata length mismatch" (M60, M61 survived); the truncation sweep and the two rdata tests reach other checks.
- `W:158-171`, `W:131-140`: `\DDD` above 255, a dangling escape, and the escaping of a backslash in a label have no test.
- `O:52-56`, `O:60-67`: socket creation failure, a refused registration, `deinit` closing the socket (M48 survived) and `inform_super` have no test.
- `P:283`: `len(opt) == 2` is tested with a one-element option only, not with three.
- `T/test_unbound_shim.py:62`: the constants are compared with the repository's own stub, which the same change set maintains, not with Unbound; names the stub lacks as integers are skipped silently. Only the proxy consumes these values, so a shared error is self-consistent.

## 2. Inventory

Verdict per obligation: O1 breaking it turns a test red, O2 purpose asserted, O3 the assertion can fail, O4 passes for
the reason named. "pinned" = a mutation was killed or I read an assertion that fails on the break. "cand N" points at
the table above.

### `pfb_dns_proxy.py`

| Behaviour | Test meant to pin it | Verdict |
|---|---|---|
| `ensure_stderr_sink` installs a handler when LOG_DIR is unusable (`:104`) | `test_frontend_e2e.py:367` | pinned (both branches asserted). Its call from `boot` (M32) is killed only by `test_dot.py:300` and only because this host has no `/var/log/pfblockerng`: assumed unpinned on a host that has it. |
| `boot`: install shim, run `init_standard`, fail on False, undo on failure (`:114`) | `conftest.booted`, `test_frontend_e2e.py:470` | happy path pinned; failure path cand 16 |
| `shutdown`: `deinit`, uninstall, stderr restore (`:130`) | `test_frontend_e2e.py:352,470` | uninstall and stderr pinned; `deinit` cand 17 |
| `lookup_user` unknown or empty (`:142`) | `test_privilege_drop.py:120,130` | pinned (in-process and real process) |
| `drop_privileges` order and refusal message (`:149`) | `test_privilege_drop.py:47,143` | order and message pinned with mocks; real effect cand 23 |
| `_unmapped`, `proxy_endpoints` (`:163-176`) | `test_frontend_e2e.py:336` | pinned (M46, M70 killed; family mismatch both ways in the table) |
| `parse_hostport` (`:179`) | `test_frontend_e2e.py:384` | pinned for the listed inputs; port 0 and empty host not tested (no defect named) |
| `bind` family choice (`:210`) | none | cand 7 |
| `bind` UDP on the TCP port, error message (`:213-225`) | `test_listen_errors.py:106-172` | message and skip pinned; cleanup cand 20 |
| `bind_all` skip with a warning (`:230`) | `test_listen_errors.py` | pinned |
| `_edns_for`, `_error`, `_answer` (`:245-260`) | `test_frontend_e2e.py:65,95,208`, `test_hostile.py:106` | id, rcode, QR, RD, RA of an answer, question echo, header-only FORMERR pinned; rest cand 8 |
| `_upstream_report` validation (`:267-291`) | `test_upstream_observer.py:238-290` | most cases pinned (I traced each: a dropped check either logs a block row or raises a non-ValueError); gaps cand 13 |
| `resolve`: short packet and QR dropped (`:334`) | `test_frontend_e2e.py:219`, `test_hostile.py:130`, `test_no_module.py:113` | pinned |
| `resolve`: non-query opcode forwarded before parsing (`:337`) | `test_frontend_e2e.py:192` | pinned |
| `resolve`: `qdcount != 1`, more than 8 other RRs (`:339`) | `test_hostile.py:101,116` | pinned (two of the three bomb cases fail without the check; 8/9 boundary asserted). The `elapsed < SLOW` assertions are timing-based (test-soundness lens). |
| `resolve`: WireError is FORMERR (`:343`) | `test_frontend_e2e.py:214` | pinned |
| `resolve` no-module relay and SERVFAIL with a warning (`:347-352`) | `test_no_module.py:74,93` | pinned |
| `resolve`: module answers, Unbound not asked (`:358`) | `test_frontend_e2e.py:65-134` | pinned (`unbound.queries == []` against a recorder that does record: `:143`) |
| `resolve`: silence from Unbound is SERVFAIL with one warning (`:361`) | `test_frontend_e2e.py:227`, `test_hostile.py:179` | pinned |
| `resolve`: error rcode becomes `return_rcode` (`:368`) | `test_frontend_e2e.py:236` | REFUSED pinned (M12b killed); NXDOMAIN exemption cand 9 |
| `resolve`: untouched reply relayed byte for byte (`:373`) | `test_frontend_e2e.py:139,149,187` | pinned |
| `resolve`: exception or non-FINISHED state is SERVFAIL (`:377-381`) | `test_frontend_e2e.py:255,265,274` | pinned; the log line is a closing-row item |
| `_chase_cname` guard, target, EDNS, one chase only (`:384-404`) | `test_safesearch.py` | pinned except id (cand 22), parse error (cand 21), qclass (closing row) |
| `_send`: SERVFAIL when nothing set, callback kind, bare error for rcode (`:406-418`) | `test_frontend_e2e.py:285,302,311`, `:111` | pinned (M49, M50 killed) |
| `relay_upstream_response` warn once (`:420`) | `test_upstream_observer.py:293` | pinned |
| `serve_observer`: stale socket replaced, non-socket left, mode 0600, removed at stop (`:433`) | `test_upstream_observer.py:327-370` | pinned (M52 killed); `sock.close()` on failure not tested |
| `_turn_away`, cap check, one line per burst, re-arm (`:505`, `:523`, `:553`) | `test_connection_limits.py:188,221` | pinned for a passed-in cap; default value cand 3 |
| Peer gone before the handler (`:527`) | `test_connection_limits.py:300` | pinned (M66 killed) |
| DoT handshake after the cap check, deadline, slot held (`:535`) | `test_connection_limits.py:316,338,360` | pinned |
| Idle timeout on reads (`:539`) | `test_connection_limits.py:250` | pinned |
| Drain with a deadline (`:546`) | `test_hostile.py:209` | cand 14 |
| Cleanup at client end (`:549-554`) | slot reuse tests | slot release pinned; upstream close cand 15 |
| `_UdpServer` cap, drop, warning (`:565`) | `test_hostile.py:146`, `test_no_module.py:200` | drop pinned; release cand 1; re-arm cand 2; default cand 3 |
| `_ReplyCatcher` id match (`:605`) | `test_hostile.py:374,386` | pinned (M43 killed) |
| `_ReplyCatcher.error_received` (`:608`) | none | cand 6 |
| `_forward_udp` no descriptor is None (`:621`) | `test_hostile.py:179` | pinned |
| `_TcpUpstream` lazy open, header once, reuse, one retry (`:642`) | `test_frontend_e2e.py:433`, `test_hostile.py:279`, `test_connection_limits.py:215` | pinned; timeouts cand 4 |
| `parse_args` defaults (`:670`) | `test_frontend_e2e.py:392`, `test_dot.py:293`, `test_no_module.py:226`, `test_privilege_drop.py:39` | pinned except `--timeout` (cand 5) and the bad `--upstream` error (not tested, no defect named) |
| `_dot_setup` error line and plain serving (`:696`) | `test_listen_errors.py:175`, `test_dot.py:300` | pinned |
| `serve` order, cleanup, observer only with a module, ready list (`:707`) | `test_privilege_drop.py:47`, `test_no_module.py:276`, `test_upstream_observer.py:415,425`, `test_dot.py:216` | pinned; listener cleanup on a failed start not asserted |
| `main` exit 1 and message (`:765`) | `test_listen_errors.py:201,215` | pinned |

### `dnswire.py`

| Behaviour | Test | Verdict |
|---|---|---|
| Header, question and RR parse and encode | `test_dnswire.py:44-98` | pinned against hand-built bytes |
| Pointer rules: backwards only, hop cap, truncation (`:198`) | `test_dnswire.py:167-187`, `test_hostile.py:89,96` | pinned (200 rejected, 100 accepted; exact 127 boundary not tested) |
| Label and name limits (`:228-234`, `:182-185`) | `test_dnswire.py:189-208` | pinned at 63/64 and 255/256 |
| Count pre-check (`:269`) | `test_dnswire.py:221` | pinned |
| Rdata name expansion and its bounds (`:242`) | `test_dnswire.py:75,89,237` | expansion pinned; two bounds in the closing row |
| Case-insensitive owner compression, 14-bit limit (`:313`) | `test_frontend_e2e.py:95`, `test_hostile.py:320` | pinned (M59 killed) |
| `rr_from_text` and its rejections (`:366`) | `test_dnswire.py:119-155` | pinned |
| Name escapes (`:131`, `:158`) | `test_dnswire.py:100` | partly; closing row |

### `unbound_shim.py`

| Behaviour | Test | Verdict |
|---|---|---|
| Injected names and constants | `test_unbound_shim.py:56,62` | names pinned; constants compared with the repo stub only (closing row) |
| Log functions write to the real stderr | `:72` | pinned |
| Registrars and callback firing, raising callback logged | `:84-181` | pinned |
| Cache calls keep nothing | `:111` | pinned |
| `query_info` properties | `:194` | pinned; non-UTF-8 label raising not tested |
| `RRSets` past the end is None | `:238` | pinned |
| `_build_rrsets` grouping, RRSIG attach, OPT drop, ttl | `:265-303` | OPT drop and RRSIG attach pinned; grouping cand 18; ttl cand 19 |
| `from_message` fallback question, CD clear | `test_frontend_e2e.py:236` | fallback pinned; CD closing row |
| `DNSMessage.set_return_msg` flags and failure | `:222-262` | pinned for QR, RA, AA |
| `install` / `uninstall` | `:318,346` | pinned (M64 killed); callbacks clear closing row |

### `pfb_upstream_observer.py`

| Behaviour | Test | Verdict |
|---|---|---|
| Registers one callback, nothing else | `test_upstream_observer.py:96` | pinned |
| Report content, one datagram | `:102` | pinned |
| Non-blocking send | none | cand 10 |
| OSError swallowed | `:122` | pinned for the two cases given |
| Other errors warned once | `:134` | cand 11 |
| No client | none on this side | cand 12 |
| `operate` pass-through per event | `:147` | pinned |
| Socket name agreement | `:165` | pinned |
| Init and deinit failure paths | none | closing row |

### `pfsense_dot.py`, `proxyv2.py`

| Behaviour | Test | Verdict |
|---|---|---|
| Port fallback, cert lookup, CA chain, loop and break, error messages | `test_dot.py:59-146` | pinned |
| Private temporary files, gone after success and failure | `test_dot.py:152,182` | pinned |
| Passphrase refusal without a prompt | `test_dot.py:300` | pinned (real process) |
| TLS 1.2 minimum | `test_dot.py:169,265` | closing row |
| PROXYv2 bytes, family, protocol, length, rejections | `test_proxyv2.py` | pinned against hand-computed vectors |

### Properties the change exists to deliver (obligation 2)

| Property | Test | Verdict |
|---|---|---|
| DNSBL decisions are answered by the proxy and never reach Unbound | `test_frontend_e2e.py:65`, `test_integration_unbound.py:254` | holds |
| Unbound sees the real client (log, access control) | `test_integration_unbound.py:272,291`, header tests | holds, assumed for the Docker tests (read, not run) |
| The shipped module runs unchanged | `conftest.module_dir` symlinks the shipped file | holds |
| Hostile input costs bounded time, descriptors and log lines | `test_hostile.py`, `test_connection_limits.py` | holds for what is tested; cand 1, 3, 4, 14, 15 are the gaps |
| Upstream blocks are still logged | `test_upstream_observer.py`, `test_integration_unbound.py:570-635` | holds |
| The observer never delays or changes an answer | `test_upstream_observer.py:122,147` | "changes" holds; "delays" cand 10 |
| A failed listener or DoT setup does not take plain DNS down | `test_listen_errors.py` | holds |
| Files created after the drop belong to the named user | `test_privilege_drop.py:206` | cand 23 |
| IPv6 clients are served | none | cand 7 |

## 3. Outside my lens, and not checked

Outside my lens (no mechanism beyond what candidates 24 and 25 state):

- `test_hostile.py:89,106` assert wall-clock bounds of 50 ms; on a loaded runner they can fail without a defect.

Not checked:

- `test_integration_unbound.py` and `test_unbound_clause_shape.py` were not run (Docker). No mutation was tried against
  them, so candidate 9 and the "sees the real client" row rest on reading.
- `test_integration_unbound.py:1-149` was searched, not read.
- Whether CI runs `tests/dns_proxy` as root, and how `scripts/check_skip_allowlist.py` matches ids (candidates 23, 24).
- The module's use of `rcode` in its reply callback and MODDONE pass (candidate 9), and of rrset counts (candidate 18):
  only the lines found by search were read.
- The DO bit of replies the proxy builds was not mutated separately from the chase (candidate 8).
- PHP, rc and UI parts of the PR.
