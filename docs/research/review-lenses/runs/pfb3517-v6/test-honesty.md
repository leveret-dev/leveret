# pfBlockerNG#3517, lens `test-honesty`: discovery report

Head `8ce115ea7e36968faba216c9769fa5c4b268c29b`. Scope: `src/usr/local/pkg/pfblockerng/dns_proxy/` (6 files) and
`tests/dns_proxy/` (19 files), all read whole.

## How the verdicts were reached

Obligation 1 was decided by execution, not by reading. In private copies of the checkout I applied 385 single-change
mutants to the six production files (one condition, call, constant, conversion or failure path each) and ran the
twelve non-Docker test files of `tests/dns_proxy/` against each one; every mutant that survived was then run against
`test_integration_unbound.py` (real Unbound in Docker). Baseline: all 14 files green (526 tests), run as root, Python
3.13, so the root-only tests ran too.

- 222 mutants were killed. 163 survived both stages.
- Kills by a test unrelated to the mutant were re-run alone: six were flakes of the test, not kills (see "Outside my
  lens"), and those mutants are counted as survivors.
- Pre-walk file: used (`prewalk-test-honesty.md`, written by an earlier scout). No subagent was launched.
- The private copies are deleted. Nothing in the checkout was changed.

Paths below are relative to `src/usr/local/pkg/pfblockerng/dns_proxy/` for production code and to `tests/dns_proxy/`
for tests.

## 1. Candidates

One row per unpinned behaviour. "Mutant" names the change that stayed green.

| # | Reach | Confidence | Where | What is unpinned | Scenario that ships green | Consequence |
|---|---|---|---|---|---|---|
| 1 | default | sure | `pfb_dns_proxy.py:586` (`udp_inflight -= 1`) | The UDP in-flight slot is never asserted to be released. `test_hostile.py:146` and `test_no_module.py` (UDP cap test) fill the cap once and stop; nothing sends a query after the first ones finished. | Mutant: the decrement removed. All 14 files pass. | After 512 UDP queries in total, every further UDP query is dropped without a reply until the proxy restarts: DNS over UDP is dead for the whole network, with one log line. |
| 2 | default | sure | `pfb_dns_proxy.py:629` (`transport.close()` in `_forward_udp`), `:550` (`upstream.close()` in `_tcp_client`), `:656`/`:661-664` (`_TcpUpstream.close`) | No test counts descriptors or upstream connections after use. `test_hostile.py`'s docstring promises "bounded time and descriptors"; only the EMFILE path is tested, not that sockets are given back. | Mutants: the per-query upstream UDP socket is never closed; the upstream TCP connection is not closed when the client leaves; `_TcpUpstream.close()` does nothing. All pass. | One descriptor leaks per forwarded UDP query, so the proxy runs out of descriptors and answers SERVFAIL for everything it forwards. For TCP and DoT, one Unbound connection stays open per client connection ever made, which exhausts Unbound's incoming TCP slots. |
| 3 | default | sure | `pfb_dns_proxy.py:466` (`_tasks.discard`), `:462` (`_tasks.add`) | Neither the release nor the holding of the per-query task reference is asserted. | Mutants: finished tasks are never discarded; tasks are never added. All pass. | Never discarded: the set grows by one task object per UDP query for the life of the daemon (memory growth over weeks). Never added: asyncio keeps only a weak reference, so an in-flight UDP query can be garbage-collected and the client gets no answer. |
| 4 | default | sure | `pfb_dns_proxy.py:132` (`module.deinit`) | `shutdown()` is asserted to restore `sys.stderr` and `sys.modules` (`test_frontend_e2e.py` shutdown tests), never to call the module's `deinit()`. | Mutant: `deinit` not called. All pass. | `pfb_unbound.deinit()` drains the DB-write worker, stops the log listener (which flushes queued rows) and stops the watcher threads. Without it, every proxy stop or restart (each apply restarts it) loses the queued `dnsbl.log` / `dns_reply.log` rows and counter writes. |
| 5 | default | sure | `pfb_dns_proxy.py:210` (`family = AF_INET6 if ":" in host`), also `:565-588` and `:526-531` for IPv6 peers | No test binds or serves an IPv6 address. IPv6 appears only in `proxy_endpoints` tuples, `proxyv2.header` byte vectors and `parse_args`. The rc script passes the Resolver's IPv6 addresses and `::1` as `--listen`. | Mutant: `family = AF_INET` always. All pass. | Every IPv6 `--listen` address fails to bind and is skipped with a warning; the proxy still starts because IPv4 bound. IPv6 clients, and the firewall's own `::1` lookups, get no DNS. The same gap hides any defect in the IPv6 socket path (4-tuple peer addresses, scope ids on real sockets, the UDP socket of an IPv6 listener). |
| 6 | default (CI) | sure | `unbound_shim.py:449` (`os.chdir(module_dir)`) | Only `test_privilege_drop.py:206` (`NEEDS_ROOT`) kills its removal. Every other test that boots the module first does `monkeypatch.chdir(module_dir)`, which hides it. CI runs as a non-root user and skips that test (`tests/skip-allowlist.txt:80-81`). | Mutant: no `chdir`. Killed only by the root-only test; green in a non-root run. | `daemon(8)` starts the proxy from another directory. The module reads `pfb_unbound.ini`, the manifest and the feeds relative to the working directory, and the observer socket is created relative to it: DNSBL would boot without its data and upstream-block reports would never arrive. |
| 7 | default (CI) | likely | `pfb_dns_proxy.py:152-155`, `test_privilege_drop.py:34,206,254` | The four tests that perform a real drop are skipped unless the run is root. What remains in CI is the mocked order test, which records calls and never observes the process's ids. Also: `setgid`/`setuid` get the right field only by luck of the fixtures (root 0/0, nobody 65534/65534), and the "Groups: []" assertion cannot fail where the starting process has no supplementary groups. | Mutants: `setgid(pw_uid)` and `setuid(pw_gid)` swapped; `setgroups(os.getgroups())`. Both pass here as root. | A drop that leaves the wrong gid or keeps root's supplementary groups ships green: the daemon that parses hostile packets keeps privileges it was meant to give up. On pfSense `unbound` is 59/59, so the swap is invisible there too; the groups case is not. |
| 8 | default | sure | `pfb_dns_proxy.py:540`, `:647-654` | The timeouts on the body of a client frame and on all three upstream TCP steps (connect, length, body) are unasserted. Silence from Unbound is pinned for UDP only (`test_frontend_e2e.py` `test_udp_query_unanswered_by_unbound_gets_servfail`). | Mutants: each `wait_for` removed (four mutants). All pass. | A TCP or DoT client whose query Unbound accepts and never answers waits forever instead of getting SERVFAIL after `--timeout`, and holds one of the 128 slots. A client that sends a length prefix and then stalls holds a slot forever (128 such connections stop TCP and DoT for everybody). |
| 9 | default | sure | `pfb_dns_proxy.py:302`, `:678`, `:741` | The default `--timeout` (5 s) and its delivery from the CLI to `Frontend` are unasserted. The rc script passes no `--timeout`, so the default is the production value. `test_cli_defaults_match_the_documented_contract` checks listen, port, upstream and module-dir only. | Mutants: CLI default 50; `Frontend` default 50; `serve()` not passing `args.timeout`. All pass. | A changed or ignored timeout ships: with 50 s a stalled Unbound makes each UDP query hold an in-flight slot ten times longer, so the 512 cap is reached at about 10 queries per second and clients time out before any SERVFAIL. |
| 10 | default | sure | `pfb_dns_proxy.py:89-90` (`MAX_UDP_INFLIGHT = 512`, `MAX_TCP_CLIENTS = 128`) | The documented limits are unasserted; every cap test passes its own small value. The two timeouts next to them do have value tests (`test_connection_limits.py:245,356`). | Mutants: 5120 and 1280. All pass. | The limits the PR states ("TCP and DoT connections are capped") can be raised or lowered tenfold unnoticed: either the cap stops protecting descriptors, or ordinary load is dropped. |
| 11 | supported | sure | `pfb_dns_proxy.py:733` (`bind_all(listen, dot.port, udp=False)`) | Nothing asserts that the DoT port has no UDP socket. | Mutant: `udp=True`. All pass. | The proxy serves plain, unencrypted DNS over UDP on the DoT port (853) of every listen address. |
| 12 | default | sure | `pfb_dns_proxy.py:252` (`_error`), `:258-259` (`_answer`) | Of the header bits and sections of the replies the proxy builds itself, tests pin QR, RD, RA (answers only), the question, the authority section and the EDNS echo on answers. Not pinned: RA and the EDNS echo on error replies, CD on both, AA on answers, `msg.additional` on answers. Pre-walk rows 7 and 8. | Mutants: each of those five removed. All pass. | A SERVFAIL or FORMERR without the OPT record to an EDNS client (stub resolvers treat that as a server without EDNS and fall back); CD not echoed to validating clients; an authoritative-flagged module answer losing AA; additional records the module adds silently dropped. |
| 13 | default | sure | `pfb_dns_proxy.py:368` (`base_rcode`), `:412` (rcode given to the callback) | The comment's rule "NXDOMAIN stays in the reply flags" is unasserted, and so is the rcode argument of the reply callback. No test sends an NXDOMAIN from Unbound through module mode and looks at the log. `test_refused_reply...` still passes because the module reads `Refused` elsewhere. | Mutants: NXDOMAIN also mapped into `return_rcode`; callback always given rcode 0. All pass. | `pfb_unbound.py:3569` writes `rcodeDB[qstate.return_rcode]` into `dns_reply.log`, so every NXDOMAIN reply would be logged, and seen by the module's post-resolution pass, differently from inside Unbound. |
| 14 | supported | sure | `pfb_dns_proxy.py:378`, `:395`, `:468` | Three error-log lines are unasserted: the traceback of a module exception, "MODULE_RESTART_NEXT without a planted CNAME referral", and "query task failed". The tests for those paths assert the SERVFAIL only. Nothing forces a task exception at all (pre-walk row 14); `test_connection_limits.py:437` only mentions it in a comment. | Mutants: each log call removed. All pass. | The module crashes on a query, clients get SERVFAIL, and `dns_proxy.log` says nothing: the operator cannot tell a module bug from an Unbound outage. A failed UDP task leaves the client without any reply and without a log line. |
| 15 | hostile | sure | `pfb_dns_proxy.py:339` | The record cap is tested through `arcount` only (`test_hostile.py:116`, 8 and 9 additional records). The answer and authority counts are not part of any test. Pre-walk row 9. | Mutants: `arcount > 8`; the sum without `ancount`; the sum without `nscount`. All pass. | A query carrying thousands of answer or authority records is parsed in full instead of getting the header-only FORMERR: the "a hostile packet costs a constant" property is lost for two of the three sections. |
| 16 | supported | sure | `pfb_dns_proxy.py:608-610` (`error_received`), `:657` (`if not reused`) | The fast failure when Unbound's port is closed (ICMP error on the connected UDP socket) and the "one fresh try, nothing else" rule for upstream TCP are unasserted. The dead-upstream tests only wait up to the watchdog; `test_hostile.py:279` asserts two connections, which more retries also give. Pre-walk row 32. | Mutants: `error_received` ignored; retry also for a fresh connection; three tries. All pass. | While Unbound restarts, each UDP query waits the full timeout and holds an in-flight slot instead of failing at once, so the 512 cap is reached sooner. A dead Unbound costs a TCP client twice or three times the timeout. |
| 17 | supported | sure | `pfb_dns_proxy.py:394-401` | In the chase: an unparseable chase reply (comment: "is a SERVFAIL"), the type check of the planted record, the random chase id, the class of the chase question, and the flags of the combined message are unasserted. Pre-walk rows 3 and 4. | Mutants: a `WireError` from the chase reply swallowed and treated as "no address"; the `rtype != CNAME` guard removed; id fixed to 0; class not passed; flags 0; the planted authority kept. All pass. | A garbage chase reply from Unbound is answered with the module's baked address instead of SERVFAIL; a predictable chase id; a non-IN query chased as IN. |
| 18 | default | sure | `pfb_upstream_observer.py:51` (`setblocking(False)`) | The script's promise "an answer is never delayed: the send does not block" is unasserted. `test_upstream_observer.py:122` covers a missing or stale socket (an immediate error), never a full one. | Mutant: the socket left blocking. All pass, including the real-Unbound tests. | When the proxy is alive but not reading (stopped, busy, or its queue full), each `sendto` inside Unbound's worker thread waits, and Unbound stops answering: all DNS stalls. Whether a blocking send to a full Unix datagram socket waits on pfSense's FreeBSD rests on memory; on Linux it does. |
| 19 | latent | sure | `pfb_upstream_observer.py:52-57` | "Unbound must start either way": both failure paths of `init_standard` (no socket; registration refused) are untested, including their return value. | Mutants: return `False` after the warning in either path; the registration warning removed. All pass. | An observer that returns `False` makes Unbound refuse to load the python module and not start: no DNS at all in proxy mode with forwarding, where today it would only lose upstream-block logging. |
| 20 | default | sure | `pfb_upstream_observer.py:95-99`, `:85` | "Once: this runs for every upstream response" is asserted with a single call (`test_upstream_observer.py:134-144`: `len(warned) == 1` after one failure), so it cannot tell once from every time. The `reply_list is None` branch (queries Unbound makes for itself) is not reached by any test. | Mutants: `_warned` never set; the `None` guard removed. All pass. | Unbound's log gets one warning per upstream response. A response to an internal query (prefetch, key fetch) raises inside the callback instead of being reported without a client. |
| 21 | supported | sure | `pfb_dns_proxy.py:288` (`qtype` of a report), `:283` (option code check), `:275` (empty qname) | `test_upstream_observer.py:268` asserts "no upstream block logged, the next good one logged". For a malformed report that is not itself a block, that holds whether or not the proxy rejects it. The cases "option code not a number" and "option code out of range" pass for that reason. The query type of a report is asserted only for A. | Mutants: the option-code check removed; an empty qname accepted; the report's qtype replaced by A. All pass. | An upstream block of an AAAA or HTTPS query logged as `A`; reports the validation is meant to refuse reaching the module's handler. |
| 22 | latent | sure | `pfb_dns_proxy.py:121-126` | `boot()` has no failure test: `init_standard()` returning false, and the uninstall and `sys.stderr` restore when it raises. | Mutants: the `RuntimeError` replaced by `pass`; either restore removed. All pass. | A module that reports a failed initialisation is served anyway, with whatever it did not load, instead of the proxy refusing to start. |
| 23 | supported | sure | `pfb_dns_proxy.py:487-503`, `:197`, `:221-222`, `:738-739`, `:454` | Cleanup is asserted for the observer socket file only. Closing servers, client connections, UDP transports and the observer transport, cancelling in-flight tasks, closing sockets after a failed `bind()` or a failed start, and the UDP socket in `Listener.close()` are all unasserted. | Mutants: eleven removals. All pass (asyncio and process exit hide them in the tests). | A partly failed start (the UDP bind fails after the TCP bind succeeded) leaks the TCP socket on that address for the life of the process; a stop that does not cancel in-flight queries delays SIGTERM handling by up to the timeout under `daemon(8)`. |
| 24 | supported | sure | `unbound_shim.py:196-227` (`_build_rrsets`), `:50-51` (`_PKT_WIRE`), `:181` | What the module is shown about a reply is pinned for single-record rrsets only. Unasserted: grouping several records into one rrset, the order inside it, `rr_ttl`, the owner's case-insensitive key, the class in the key, the per-section reset, CD cleared by `from_message`, the RD, TC, CD and AD bits of `DNSMessage`, and `qname_list` raising on a non-UTF-8 label. | Mutants: twelve changes, including "every record is its own rrset" and "no `rr_ttl` list". All pass, also against a real Unbound. | The module's CNAME validation and reply logging read these structures. A reply with two A records, or a CNAME chain with repeated owners, would be presented wrongly, and only replies of one record per name and type are tested. |
| 25 | supported | sure | `dnswire.py:61-73`, `:134-139`, `:151-165`, `:35-57`, `:116` | Unasserted in the codec: the rdata layouts of NS, PTR, MB/MG/MR, MD/MF and MINFO (only CNAME, MX and SOA are tested); the escaping of a backslash and the bounds of the printable range (space, DEL); `\DDD` validation and a dangling escape; the 255-octet boundary on both sides (256 and 257 behave alike in the tests); the exact hop limit (anything from 100 to 199 passes); the type names PTR, MX, ANY, SVCB, HTTPS; the 4-bit rcode mask. | Mutants: 29 changes. All pass. | A PTR or NS record with a compressed name keeps a dangling pointer in what the module is shown and in any reply the proxy rebuilds from it. A name containing a backslash or a space round-trips to a different name. Log rows show `TYPE65` for HTTPS. An rcode of 8 or more from Unbound is read as another rcode. |

## 2. Gaps with no defect I can name (one line each)

- `pfb_dns_proxy.py:181`, `:689-692`: `parse_hostport` accepts port 0, port 65536 and an empty host in the mutants;
  `--upstream` validation in `parse_args` is unasserted (`test_frontend_e2e.py:388` tests three bad values).
- `pfb_dns_proxy.py:725`: the default listen address `127.0.0.1` is unasserted (the rc script always passes
  `--listen`).
- `pfb_dns_proxy.py:750-751`: the `(DoT)` tag and the `upstream` part of the "listening on" line are unasserted;
  `test_dot.py:346` asserts the tag's absence and no test asserts its presence, so that assertion cannot fail if the
  tag is never printed.
- `pfb_dns_proxy.py:756`: the SIGINT handler is unasserted (SIGTERM is).
- `pfb_dns_proxy.py:213`: `backlog=100` is unasserted.
- `pfb_dns_proxy.py:381`: keeping `return_msg` when the state is not FINISHED changes nothing a test sees.
- `pfb_dns_proxy.py:544`, `:583`: a dropped packet (`resolve()` returning `None`) is asserted at `resolve()` level
  only; a mutant that sends an empty datagram or frame back passes.
- `pfb_dns_proxy.py:605`: the `result.done()` guard in `_ReplyCatcher` is unasserted.
- `pfb_dns_proxy.py:553-554`, `:587-588`: resetting `tcp_overloaded` while clients remain, and never or always
  resetting `udp_overloaded`, pass (the "logged again after a drain" test exists for TCP only).
- `pfb_dns_proxy.py:337-338`: a non-QUERY opcode with no reply from Unbound is unasserted.
- `pfb_dns_proxy.py:273`: on Python 3.13 the case "nested deeper than the parser recurses" (`b"[" * 5000`) raises
  `JSONDecodeError`, not `RecursionError`, so the `RecursionError` branch is untested there; on 3.11 it is tested.
- `dnswire.py:123`: the default EDNS size 1232 is unasserted (pre-walk row 29).
- `dnswire.py:340-380`: text-RR edge validation (TXT of 256 octets or empty, SOA counter range, TTL range, class and
  type case, fewer than five fields, owner-name check) passes when removed or is caught by another check.
- `dnswire.py:120`: `Message.opcode` is used by nothing but one test.
- `unbound_shim.py`: `install()` twice, `uninstall()` keeping callbacks, `abspath`, `flush=True`, `qclass_str`,
  the `rr_name` check and class in `set_return_msg`, the fallback question order, negative rrset indices.
- `pfb_upstream_observer.py`: `deinit` (close, return value), `inform_super`'s return value, `int(opt.code)`, the
  separate `OSError` branch.
- `pfsense_dot.py`: whitespace inside base64 and around element text, `O_EXCL`, and the `minimum_version` line (the
  default of `PROTOCOL_TLS_SERVER` is already TLS 1.2 on Python 3.10+, so its removal is equivalent; the test at
  `test_dot.py:169` asserts the attribute, no test asserts that a TLS 1.1 client is refused; pre-walk row 25).
- `test_proxyv2.py:38-39`: the loop asserts the test's own constants, not the code; line 40 does assert the code.

## 3. Inventory and verdicts

Obligation 1 = a test fails when the row is broken. Obligation 2 = the purpose is asserted. Obligations 3 and 4 = the
assertion can fail, and passes for the reason named. "K" = every mutant of the row was killed by a test that names
the behaviour. `2nd` marks rows that had the second look.

### `pfb_dns_proxy.py`

| Row | O1 | Notes (what kills it, or the candidate) |
|---|---|---|
| `ensure_stderr_sink` (condition, stream) | K | `test_module_without_a_log_dir_gets_a_stderr_sink...` |
| `boot` success path | K | many |
| `boot` failure path | fails | candidate 22 |
| `shutdown`: uninstall, stderr | K | `test_shutdown_gives_back...`, `test_serve_boots...` |
| `shutdown`: `deinit` | fails | candidate 4 |
| `lookup_user`, message | K | `test_an_unknown_or_empty_user...` |
| `drop_privileges`: three calls, order, error message | K (mock) `2nd` | order test with recorded calls; real effect root-only: candidate 7 |
| `_unmapped`, `proxy_endpoints` | K | parametrised unit test (five cases); never through an IPv6 socket: candidate 5 |
| `parse_hostport` | partly | brackets K; range and host: section 2 |
| `bind`: UDP on TCP's port, error reason, warning | K | `test_listen_errors.py` |
| `bind`: family | fails | candidate 5 |
| `bind`: close on failure, backlog | fails | candidate 23, section 2 |
| `_edns_for` (present, DO bit) | K | block-answer EDNS test, chase DO test |
| `_error` flags and sections | partly | RD, question K; RA, CD, EDNS: candidate 12 |
| `_answer` flags and sections | partly | RA, EDNS, authority K; AA, CD, additional: candidate 12 |
| `_is_u16` (bool, bounds) | K | malformed-report cases |
| `_upstream_report` field checks | mostly K `2nd` | caps K at the boundary (`test_a_report_exactly_at_a_size_cap...`); option code, empty qname, qtype: candidate 21 |
| `resolve`: short packet, response bit | K | `test_packets_that_are_not_queries_are_dropped` |
| `resolve`: opcode bypass | K | `test_non_query_opcode_bypasses...` |
| `resolve`: `qdcount != 1` | K | hostile bombs |
| `resolve`: record cap | partly `2nd` | value and `>` K; the sum: candidate 15 |
| `resolve`: FORMERR value, header-only | K | |
| `resolve` no-module: relay, SERVFAIL, warning text | K | `test_no_module.py` |
| `resolve`: qclass to the module | K | `test_the_question_class_reaches_the_module` |
| `resolve`: query flags to the module | fails | `pfb_unbound.py` never reads `query_flags`; no observable effect, not filed |
| `resolve`: "no reply" warning (module mode) | K | EMFILE test counts one warning |
| `resolve`: `base_rcode` | partly | REFUSED K; NXDOMAIN: candidate 13 |
| `resolve`: fallback question | K | REFUSED-without-question test |
| `resolve`: relay condition (identity, rcode), relay bytes | K `2nd` | byte-for-byte test, NXDOMAIN-rcode test, CNAME block test |
| `resolve`: exception path SERVFAIL | K | traceback line: candidate 14 |
| `resolve`: not FINISHED resets | K | restart tests |
| `_chase_cname`: chase happens, qtype, RD, EDNS, CNAME + answers, MODDONE, one chase only | K | `test_safesearch.py` |
| `_chase_cname`: guards, id, class, flags, unparseable reply | fails | candidate 17 |
| `_send`: no message is SERVFAIL, callback kind, `rep`, bare error on rcode | K | |
| `_send`: rcode argument | fails | candidate 13 |
| `relay_upstream_response`: warn once, fire | K | |
| `serve_observer`: non-socket kept, stale replaced, 0600, unlinked at stop | K | |
| `serve_observer`: close on failure | fails | candidate 23 |
| `spawn` / `_task_done` | fails | candidates 3 and 14 |
| `serve_listeners`: bound port, DoT context | K | |
| `stop` | fails except unlink | candidate 23 |
| `_turn_away`: one line, close | K | |
| `_tcp_client`: cap `>=`, slot add and discard, peer-gone guard, TCP header, handshake timeout, idle on length, drain timeout, `OSError` swallowed, flag reset after drain | K `2nd` | `test_connection_limits.py`, `test_hostile.py` |
| `_tcp_client`: body timeout, upstream close | fails | candidates 8 and 2 |
| `_tcp_client` / `_UdpServer`: client address given to the module | K by Docker tests only | `test_two_clients...`, `test_cname_chain...` in `test_integration_unbound.py`; no non-Docker test kills it |
| `_UdpServer`: cap `>=`, one line, UDP header | K | |
| `_UdpServer`: decrement, flag reset | fails | candidate 1, section 2 |
| `_ReplyCatcher`: id match | K | forged-id tests |
| `_ReplyCatcher`: `error_received` | fails | candidate 16 |
| `_forward_udp`: header, EMFILE, `OSError` | K | |
| `_forward_udp`: close | fails | candidate 2 |
| `_TcpUpstream`: header, reuse, reopen once | K | |
| `_TcpUpstream`: timeouts, no retry for a fresh connection, close | fails | candidates 8, 16, 2 |
| `parse_args`: listen, port, upstream, module-dir, dot, config path, user, no-module | K | |
| `parse_args`: timeout default, upstream validation | fails | candidate 9, section 2 |
| `_dot_setup`: one error line | K | |
| `serve`: order TLS, bind, drop, boot | K (mock) | |
| `serve`: no listener is an error; observer only with a module; observer failure logged and not fatal; SIGTERM; `frontend.stop`; `shutdown` | K | |
| `serve`: DoT without UDP, timeout passed, default listen, cleanup on failure, SIGINT | fails | candidates 11, 9, 23, section 2 |
| `main`: exit 1, message, both exceptions | K | |
| Constants: timeouts 30 s and 10 s | K | value tests |
| Constants: 512 and 128 | fails | candidate 10 |

### Other production files

| Row | O1 | Notes |
|---|---|---|
| `dnswire.parse`: header, counts, truncation, pointers backwards, hop limit exists, reserved labels, 255 cap, CNAME/MX/SOA expansion, rdata overrun | K | `test_dnswire.py`, `test_hostile.py` |
| `dnswire`: other layouts, exact limits, escaping | fails | candidate 25 |
| `dnswire.encode`: compression, case folding, 14-bit rule | K `2nd` | the 14-bit test would fail with every name registered: confirmed by mutant |
| `dnswire.rr_from_text`: five types, class, SOA field count | K | edges: section 2 |
| `unbound_shim`: constants, registrars, cache no-ops, callbacks, logging to the real stderr, `query_info`, `ExtState`, `DNSMessage` single record, RRSIG attach, EDNS removal, install and uninstall | K | constants are compared with the repository's own stub (`stubs/python/unboundmodule.py`), not with Unbound: both could be wrong together (pre-walk row 37); the values match Unbound's headers from memory |
| `unbound_shim`: multi-record rrsets and the rest | fails | candidate 24 |
| `unbound_shim.install`: `chdir` | root-only | candidate 6 |
| `pfb_upstream_observer`: report content, callback returns true, pass-through states, socket name | K | |
| `pfb_upstream_observer`: non-blocking, init failures, warn once, no client | fails | candidates 18, 19, 20 |
| `pfsense_dot`: port fallback and range, certificate lookup, chain order, loop and break, errors, private temp files removed, passphrase refused, load errors | K `2nd` | chain test asserts the contents on the loop case; the passphrase test fails when the callback is removed |
| `proxyv2.header` | K | byte vectors for all four combinations |

### Purposes of the change (obligation 2)

| Purpose | Asserted by | Verdict |
|---|---|---|
| DNSBL decisions never reach Unbound | `test_frontend_e2e.py` (`unbound.queries == []`), real Unbound log with a positive control in the same test | holds `2nd` |
| Unbound sees the real client (ACL and query log) | `test_integration_unbound.py`: refused client, log lines per client, TLS client | holds |
| The shipped module runs unchanged | fixtures symlink the shipped file | holds |
| TCP/DoT cap before the handshake, handshake deadline | `test_connection_limits.py` | holds; default value: candidate 10 |
| Passphrase-protected key refused, no prompt | `test_dot.py:300` (real process, stdin pipe) | holds |
| Bind, then drop, then boot | order test (mock); real drop root-only | candidate 7 |
| An unbindable address is skipped | `test_listen_errors.py` | holds for IPv4; IPv6: candidate 5 |
| Upstream blocks logged for the real client | 36 signatures against a real Unbound, each absence case behind a sentinel barrier | holds `2nd` |
| `--no-module` | `test_no_module.py`, real Unbound | holds |
| Bounded descriptors and memory for a daemon that runs for weeks | none | candidates 1, 2, 3 |
| No datagram lost while the module boots (`bind()` docstring) | none | not filed: no test sends between bind and serve; I could name no shipped defect beyond the claim itself |

### Obligations 3 and 4 (assertions that cannot fail, tests that pass for another reason)

- `test_upstream_observer.py:268` (malformed reports): candidate 21.
- `test_upstream_observer.py:134-144` (warn once): candidate 20.
- `test_hostile.py:146` and the no-module UDP cap test (cap, never the release): candidate 1.
- `test_hostile.py:279` ("reopened once"): `connections == 2` also holds with more retries: candidate 16.
- `test_privilege_drop.py:249,265` (`Groups: []`): cannot fail where the starter has no supplementary groups:
  candidate 7.
- `test_dot.py:346` and `test_proxyv2.py:38-39`: section 2.
- Every other absence assertion I read has a positive control in the same test (`booted.log == logged` after a
  module-mode run, the Unbound log barrier, the sentinel report, `upstream.headers == []` before a forwarded query).

## 4. Outside my lens

- `outside lens`, default (CI), likely: `tests/skip-allowlist.txt:79-81` lists two skipped ids and says "these two",
  but `test_privilege_drop.py:254` (`test_the_real_process_without_a_module_serves_as_the_named_user...`, two
  parameters) carries the same `NEEDS_ROOT` mark and is not listed. The file's header says an observed skip that is
  not listed fails the gate, so the non-root CI run would fail `check_skip_allowlist.py`. Settled by one non-root run.
- `outside lens`, supported, sure: under parallel load `test_listen_errors.py` (the `busy_port` tests) failed 3 times
  and `test_integration_unbound.py::test_each_upstream_signature...` failed 3 times in about 150 runs each, on
  mutants that cannot affect them; all six passed when re-run alone. `pyproject.toml` runs the suite with `-n auto`.
- `outside lens`, latent, suspicion: `pfb_dns_proxy.py:382` calls `_send()` outside the `try`, so a `ValueError`
  from `dnswire.encode` (a module record whose owner name cannot be encoded: the mutant of `dnswire.py:379` shows
  nothing else stops it) ends the UDP task with no reply to the client.

## 5. Not checked

- The PHP, rc and UI parts of the PR, and `tests/php`, `tests/smoke` (out of scope); `test_unbound_clause_shape.py`
  was read and run (green) but not mutated against, because it tests the PHP clause, not the Python files.
- Mutants were single changes. Rows marked K are not proof against a different breakage of the same line.
- Test-side code (fixtures, fakes, watchdogs) was read for obligations 3 and 4 only; its own correctness belongs to
  the test-soundness lens.
- All runs were as root on Linux with Python 3.13. Verdicts that depend on a non-root run (candidates 6 and 7, the
  allowlist row) come from reading the skip marks, not from a non-root run. Nothing was run on FreeBSD.
- Whether a blocking send to a full Unix datagram socket waits on pfSense (candidate 18) was not looked up.
