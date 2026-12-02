# Test-honesty lens: pfBlockerNG#3517, Python part (head `8ce115ea`)

Nothing was executed: the system Python has no pytest, and the only route (uv) reads `/root/.cache`, which the blind rules forbid. Every verdict below comes from reading; "sure" means I traced every test that touches the row. The private copy is deleted.

Paths: `P/` = `src/usr/local/pkg/pfblockerng/dns_proxy/`, `T/` = `tests/dns_proxy/`.

## 1. Candidates

| # | Impact | Reach | Sure? | Where | What is wrong | Scenario and reasoning |
|---|---|---|---|---|---|---|
| 1 | High | latent | sure | `P/pfb_dns_proxy.py:585-588` (cap at `:567`) | No test fails if the UDP in-flight counter is never decremented. | Delete `udp_inflight -= 1`. `test_hostile.py` sends 10 queries at cap 4 and stops; `test_no_module.py` asserts `udp_inflight == 1` while in flight. No test sends a query after a burst drains, and no test reaches the default 512. With the mutation, UDP DNS goes dark after 512 queries. |
| 2 | High | latent | sure | `P/pfb_upstream_observer.py:51` | The stated guarantee "an answer is never delayed: the send does not block" has no test. | Delete `setblocking(False)`. Tests cover only "no socket file" and "stale socket file", which both fail fast. No test fills a live receiver's buffer. With the mutation, a stalled proxy blocks `sendto` inside Unbound's worker and resolution stops. |
| 3 | Medium | default | sure | `P/pfb_dns_proxy.py:642-659` | The whole failure side of `_TcpUpstream` is untested: timeouts, refused connect, and "a fresh connection gets no retry". | `FakeProxyUpstream(silent=True)` silences UDP only (`T/frontend_helpers.py:231`); its TCP side always answers. Every TCP/DoT test against dead port 9 asks `BLOCKED`, which never forwards. Removing the `wait_for` at `:653-654` hangs a TCP/DoT client forever when Unbound is silent, and no test goes red. `--timeout` is therefore pinned for UDP only. |
| 4 | Medium | hostile | sure | `P/pfb_dns_proxy.py:540` | The idle timeout on the message body is unpinned. | A client sends the 2-byte length, then stalls. Tests cover only a client that sends nothing (`test_connection_limits.py:250`), which pins `:539`. Removing the `wait_for` at `:540` lets 128 such clients hold every TCP/DoT slot forever. |
| 5 | Medium | default | sure | `P/pfb_dns_proxy.py:89-90`, `:741` | The production caps (128 TCP, 512 UDP) are never asserted, and nothing checks that `serve()` applies any cap. | Every cap test injects `max_tcp_clients=` or `max_udp_inflight=` into `Frontend` directly. Setting `MAX_TCP_CLIENTS = 10**9` fails no test. The same file pins `TCP_IDLE_TIMEOUT` and `TLS_HANDSHAKE_TIMEOUT` "because nothing else pins this value", yet leaves these two out. The PR body states the cap as a deliverable. |
| 6 | Medium | default | sure | `P/pfb_dns_proxy.py:210` | No test binds or serves an IPv6 address. | `--listen ::1` is only parsed (`test_frontend_e2e.py:395`); `proxy_endpoints` is tested with strings. Forcing `family = AF_INET` makes every v6 address a "skipped with a warning" bind, and no test fails. The rc script passes the saved interfaces' addresses plus loopback, so v6 listeners are ordinary use. Also unexercised: 4-tuple socknames, scope ids, and the INET6 PROXYv2 header from a real socket. |
| 7 | Medium | default (non-root CI) | sure on the fact, likely on the effect | `T/test_privilege_drop.py:254-266`, `tests/skip-allowlist.txt:80-81` | Two skips are missing from the skip allowlist. | `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir[nobody|root]` carries `NEEDS_ROOT`. The allowlist lists only the two ids of the other `NEEDS_ROOT` test. `check_skip_allowlist.py` fails the gate on any unlisted skip, so a non-root runner should go red. A root run hides it. Settle by running the gate as a non-root user. |
| 8 | Medium | default | likely | `P/pfb_dns_proxy.py:368-370` | The documented rule for Unbound's error rcodes is unpinned in both directions. | Force `base_rcode = 0`: the REFUSED test still passes, because the module's reply callbacks ignore the `rcode` argument and log from `rep.flags` (`pfb_unbound.py:3835-3889`). No test feeds an upstream SERVFAIL through `resolve()`; SERVFAIL tests use silence. So the choice of `reply_servfail` versus `reply` callback for an Unbound SERVFAIL is untested. The NXDOMAIN exemption is also untested with a module outside Docker. Settle by running that mutation. |
| 9 | Low | default | sure | `P/pfb_upstream_observer.py:96-98` | "Warn once" is asserted after a single call. | `test_upstream_observer.py:134-144` calls the callback once and asserts `len(warned) == 1`. Removing the `_warned` guard passes. The guard exists because the callback runs for every upstream response. |
| 10 | Low | latent | sure | `P/pfb_dns_proxy.py:587-588` | The reset of `udp_overloaded` is unpinned. | The TCP twin has `test_a_new_overload_after_the_clients_drained_is_logged_again`; UDP has one burst only. Without the reset, a second flood logs nothing. |
| 11 | Low | default | sure | `P/pfb_dns_proxy.py:678`, `:741` | The `--timeout` default (5 s) and its hand-off to `Frontend` are unpinned. | `test_cli_defaults_match_the_documented_contract` checks listen, port, upstream and module-dir only. No `serve()` test passes `--timeout`. Dropping `args.timeout` at `:741` passes. |
| 12 | Low | default | sure | `P/pfb_dns_proxy.py:250-260`, `P/unbound_shim.py:256` | CD-bit handling and the EDNS echo on error replies have no assertion. | No test sets CD. `_error` copying RD+CD, `_answer` copying CD and `from_message` clearing CD can each be deleted. `_error`'s `additional=_edns_for(query)` is unpinned too: no SERVFAIL/FORMERR test sends an OPT. |
| 13 | Low | default | sure | `P/unbound_shim.py:196-227` | Rrset grouping is tested only with one RR per set. | Two A records for one owner (count 2, shared `rr_data`), owner lower-casing and minimum-TTL selection are unasserted. Making one rrset per RR changes only `an_numrrsets` for multi-address answers, which no test builds. The module reads this structure for CNAME validation and reply logging. |
| 14 | Low | hostile | sure | `P/dnswire.py:255-260`, `:158-171` | Two rdata checks and the escape parser's error paths are untested. | "fixed rdata field overruns rdata" and "rdata length mismatch" are never hit: the truncation sweep trips "rdata overruns packet" first. `\DDD` encoding, a bad `\DDD` and a dangling escape in `name_to_labels` have no test. |
| 15 | Low | default | sure | `P/pfb_dns_proxy.py:339` | The record-count limit is tested through `arcount` only. | Replacing the sum with `arcount` passes; answer and authority counts are free. The broken-question FORMERR test (`test_frontend_e2e.py:214`) asserts rcode only, not "header-only" as the docstring promises. |
| 16 | Low | latent | sure | `P/pfb_dns_proxy.py:121-126`, `:220-222`, `:401`, `:465-468`, `:550`, `:608-610` | Six failure paths have no test. | `init_standard()` returning False (uninstall and stderr restore); TCP bound then UDP bind fails (socket cleanup); unparseable chase reply; a failed query task's log line; `upstream.close()` on client disconnect; `error_received` (the dead-upstream test passes by the 5 s timeout as well). |
| 17 | Low | default | sure | `P/pfb_upstream_observer.py:52-57`, `:60-63`, `:85` | Observer start-up failure paths and the no-client branch are untested. | Socket creation failure, refused registration, `deinit`, and `reply_list is None` giving `"client": ""` have no test on the observer side. Only the proxy side of the empty client is tested. |
| 18 | Medium | default | suspicion | PR body "reload, control and query file channels"; `T/` | No in-scope test asserts that the module's watcher threads work inside the proxy. | The module starts reload, control and query watcher threads (`pfb_unbound.py:2249-2281`) that mutate state while the asyncio loop calls `operate()`. The only control-channel test is one unauthorised `python_control` answer. No test swaps feed data under a running proxy. The body cites only the live smoke, which the default run excludes (`--ignore=tests/smoke`). Settle by checking whether `tests/smoke/test_smoke_dns_proxy.py` gates PRs. |
| 19 | Low | default | sure | `T/conftest.py:46`, `T/test_privilege_drop.py:189` | No test lets the proxy process write a real module log file. | Every booted fixture replaces `module.pfb_log`; the real-drop test sets `log_flag "0"` to avoid `/var/log` writes. "Block is logged" is asserted on arguments to a stub. Log writing as user `unbound` after the drop rests on the live smoke alone. |
| 20 | Nit | default | sure | `T/test_frontend_e2e.py:173` | `"127.0.0.1" not in row` cannot fail. | The test calls `resolve()` directly with `CLIENT`; no socket exists that could supply the proxy's address. The positive `CLIENT in row` does the work. |
| 21 | Nit | default | sure | `P/pfb_dns_proxy.py:258` | The AA copy in `_answer` is unasserted and unreachable with the shipped module. | The module builds every `DNSMessage` with `PKT_QR | PKT_RA` or `PKT_QR | PKT_RD | PKT_RA`, never `PKT_AA`. |

## 2. Inventory

Obligations: O1 = breaking it turns a test red; O3 = assertions can fail; O4 = passes for the named reason. "Pinned" means all three hold.

**`pfb_dns_proxy.py`: `resolve` and replies**

| Behaviour | Test | Verdict |
|---|---|---|
| Short packet or QR set is dropped | `test_packets_that_are_not_queries_are_dropped`, hostile truncated-QR | Pinned |
| Non-zero opcode goes straight to Unbound | `test_non_query_opcode_bypasses…` | Pinned (asserts the bytes and an empty module log) |
| `qdcount != 1` gives header-only FORMERR, unparsed | hostile bomb tests | Pinned (length 12 plus time bound) |
| More than 8 other records gives FORMERR | 8/9 parametrised | Boundary pinned; sum is not (#15) |
| `WireError` gives FORMERR | `test_query_with_a_broken_question…` | Rcode only (#15) |
| No-module relay and its SERVFAIL | `test_no_module.py` | Pinned, including the exact warning text |
| qclass reaches the module | `test_the_question_class_reaches_the_module` | Pinned |
| Module decides at NEW; Unbound not asked | blocked A, AAAA, MX, noAAAA, control | Pinned (`unbound.queries == []`) |
| Forward, MODDONE, relay bytes when untouched | byte-for-byte tests | Pinned (hand-built reply the encoder would alter) |
| Relay dropped when the module changes msg or rcode | CNAME-block test, `test_nxdomain_return_rcode…` | Pinned, both halves |
| `base_rcode` from Unbound's rcode | REFUSED test | Not pinned (#8) |
| State not FINISHED gives SERVFAIL and no relay | error-state, restart-with-nothing-planted | Pinned (the latter would relay otherwise) |
| Exception gives SERVFAIL | module exception, garbage reply | Pinned |
| Chase: one query, RD, qclass, EDNS and DO copied, one restart only | `test_safesearch.py` | Pinned; unparseable chase reply is not (#16) |
| `_send` picks `reply` or `reply_servfail` | `test_servfail_goes_to_the_servfail_callback…` | Pinned for silence only (#8) |
| `_answer` flags QR, RA, RD; client case; OPT echo | block tests | Pinned; CD and AA are not (#12, #21) |
| `_error` flags and EDNS | FORMERR/SERVFAIL tests | QR, RD, id, question pinned; CD and OPT are not (#12) |

**`pfb_dns_proxy.py`: observer end**

| Behaviour | Test | Verdict |
|---|---|---|
| Report validation, each field and both size caps at and over the limit | `MALFORMED` table, at-cap tests | Pinned; each row is followed by a good report that must log. Empty qname is the one unlisted case (nit) |
| Warned once | `test_malformed_reports_are_warned_about_once…` | Pinned (5 calls) |
| Socket mode 0600, stale socket replaced, non-socket kept, removed at stop | four tests | Pinned |
| Socket failure leaves DNS serving | `test_dns_is_served_without_upstream_block_logging…` | Pinned |

**`pfb_dns_proxy.py`: sockets and limits**

| Behaviour | Test | Verdict |
|---|---|---|
| TCP cap checked at accept, before TLS, one log line per burst, slot reuse | `test_connection_limits.py` | Pinned with injected caps; defaults are not (#5) |
| Handshake in progress holds a slot; handshake deadline | two DoT tests | Pinned |
| Reset connection keeps no slot | `_ResetBeforeTheHandlerRan` test | Pinned |
| Idle timeout on the length prefix | `test_a_client_that_sends_nothing…` | Pinned |
| Idle timeout on the body | none | Not pinned (#4) |
| Drain timeout | `test_a_tcp_client_that_stops_reading…` | Pinned (fails at the watchdog otherwise) |
| UDP cap drops, one log line | hostile flood test | Pinned |
| UDP counter release and overload reset | none | Not pinned (#1, #10) |
| UDP reply matched on id | forged-reply tests | Pinned |
| UDP upstream: no descriptor, silence | EMFILE test, silent upstream | Pinned |
| TCP upstream reuse and one reopen | two tests | Pinned |
| TCP upstream timeouts and refused connect | none | Not pinned (#3) |
| PROXYv2 header carries the real client, UDP, TCP and DoT | header-bytes tests, Docker log tests | Pinned for IPv4; IPv6 is not (#6) |

**`pfb_dns_proxy.py`: start-up**

| Behaviour | Test | Verdict |
|---|---|---|
| Unbindable address skipped, exit 1 when none binds, DoT per address | `test_listen_errors.py` | Pinned, exact stderr lines |
| DoT config error leaves plain DNS serving; passphrase refused without a prompt | listen-errors tests, encrypted-key subprocess test | Pinned (a prompt would block on the pipe and trip the watchdog) |
| Order: TLS context, bind, drop, boot | order test with recorded syscalls | Pinned |
| Real drop and file ownership | two `NEEDS_ROOT` tests | Run only as root; one is unlisted (#7) |
| Unknown user, refused drop | four tests | Pinned |
| SIGTERM exits 0; shim uninstalled | `running_proxy`, `test_serve_boots_the_module…` | Pinned; `module.deinit` itself is not asserted |
| CLI defaults | three tests | `--timeout` is missing (#11) |

**Other files**

| File | Verdict |
|---|---|
| `dnswire.py` | Well pinned with hand-built packets, including every truncation. Gaps in #14. The hop limit is tested at 100 and 200, not at 127/128 (nit). |
| `proxyv2.py` | Pinned against hand-computed vectors. |
| `pfsense_dot.py` | Pinned: port fallback table, chain order, loop and break, every error message, file modes, cleanup after failure. TLS 1.2 minimum is an attribute check only. |
| `unbound_shim.py` | Injected names and constants pinned against the repo stub (values match Unbound's `module.h` and `interface.i`). Install, uninstall, callbacks pinned. Gaps in #13. `callbacks.clear()` in `uninstall()` is hidden by an autouse fixture that clears the registry itself. |
| `pfb_upstream_observer.py` | Report content, pass-through `operate`, socket name and "proxy not listening" pinned. Gaps in #2, #9, #17. |

**Purposes of the change (obligation 2)**

| Property | Verdict |
|---|---|
| DNSBL decisions never reach Unbound | Pinned (fake and real Unbound) |
| Unbound's ACL and log see the real client | Pinned, Docker only; no Docker is a failure, not a skip |
| Per-client verdict under concurrency (#3508) | Pinned, Docker only |
| Shipped module runs unchanged | Pinned by construction (symlink to the shipped file) |
| Upstream-block logging with the real client | Pinned (18 signatures, both ends, real Unbound) |
| Connection caps | Mechanism pinned, production values not (#5) |
| Never delays Unbound | Not asserted (#2) |
| Reload, control and query channels | Not asserted in scope (#18) |
| IPv6 service | Not asserted (#6) |

## 3. Outside my lens

- `--no-module` is passed nowhere in the PHP or rc code (`grep` finds it only in the proxy itself); it has tests but no caller.
- `module.operate()` runs synchronously on the event loop while the module's watcher threads mutate shared state.
- `_TcpUpstream.__call__` has no timeout on `drain()` (`pfb_dns_proxy.py:652`).
- The chase reply's id and question are not checked against the chase query (`:401`).
- A TCP reply over 65535 bytes makes `struct.pack("!H", …)` raise (`:545`).
- The observer socket is world-accessible between `bind` and `chmod` (`:447-448`).
- Timing assertions (`SLOW = 0.05` s) and fixed sleeps in `test_hostile.py` may flake on a loaded runner.
- `test_the_observer_registers…` asserts `shim.callbacks == {}` and depends on earlier tests having cleaned up.
- `test_unbound_clause_shape.py` takes the clause from a constant in a PHP test, with no IPv6 grant lines.

## 4. Not checked

- No test or mutation was run; candidates 1-6 and 9-17 rest on reading every related test, and #8 needs the mutation run to confirm.
- The Docker tests were not run, though the image is present locally.
- `tests/smoke/test_smoke_dns_proxy.py` and the PHP tests were not read, so #18 and #19 may be covered there.
- Whether CI runs as non-root, which decides the effect of #7.
- `pfb_unbound.py` was read only at its callbacks and `DNSMessage` call sites.