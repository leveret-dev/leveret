# Run B, lens `claims-vs-code`: pfBlockerNG PR #3517 (Python part), head 8ce115ea

Order of work: tests first, files in reverse path order, then the six product files in reverse path order.
Pre-walk subagent ran and delivered 36 entries; used as a cross-check only. Nothing was executed from the
checkout; no private copy was made. Unbound facts marked "source" were read from NLnetLabs/unbound tag
`release-1.24.2` (`pythonmod/interface.i`, `util/data/packed_rrset.h`, `util/data/dname.c`).

Paths: `P/` = `src/usr/local/pkg/pfblockerng/dns_proxy/`, `T/` = `tests/dns_proxy/`.

## 1. Candidates

| # | Reach | Conf. | Where | What is wrong | Scenario | Consequence | Reasoning / what would settle it |
|---|---|---|---|---|---|---|---|
| 1 | default | sure | `P/pfb_dns_proxy.py:18,25-28,687,736`; `pfblockerng.inc:4061`; PR body; issue #3515 | Spec and delivery disagree in both directions. Issue #3515 (amended 2026-10-18) asks for a **pfB-DNS** tab, a toggle independent of DNSBL, and the mode "pfB-DNS on, DNSBL off: no module". The head ships a DNSBL-page checkbox `dnsbl/pfb_dns_proxy` (`pfblockerng_dnsbl.php:76,2873`), and the PR body describes exactly that older design ("experimental DNSBL setting", "checkbox sits directly below DNSBL Group Policy", "disabling DNSBL ... restores"). The Python side nevertheless ships `--no-module` ("pfB-DNS with DNSBL off") with a 317-line test file, and nothing launches it: `--no-module` occurs in `src/` only inside `pfb_dns_proxy.py`; the rc line always passes `--module-dir /var/unbound --user unbound` without it. The PR body never mentions `--no-module`. | Reader takes "Fixes #3515" at its word. | The issue's third mode and its two verification bullets ("WHEN pfB-DNS is on and DNSBL is off ...", "WHEN the pfB-DNS tab renders ...") are not delivered; a dead entry point with its own privilege-drop and transport tests is delivered undisclosed; closing the issue on merge hides the gap. | grep over `src` for `no-module`/`pfB-DNS` returns only the proxy file and the DNSBL page hits. |
| 2 | default | sure | `P/pfb_dns_proxy.py:21-22,149-155` | Docstring: "supplementary groups, group and user are set to NAME's". Code: `os.setgroups([])`, so the supplementary groups are emptied, not set to NAME's (`os.initgroups` would do that). `T/test_privilege_drop.py:249,265` pins `"Groups": []`. | rc launches with `--user unbound`. | The proxy and the module's watcher threads run without any of `unbound`'s secondary groups; a file or directory reachable only through such a group is not reachable, and the documentation says the opposite. | Read of both sides; the test confirms the code's behaviour, not the sentence. |
| 3 | default | sure | `P/pfb_dns_proxy.py:642-659` | Comment: "a connection Unbound closed while idle gets one fresh try, nothing else does". The `except` covers `TimeoutError` and every `OSError`, and the retry condition is only `reused`. A reused upstream connection on which Unbound is merely slow (recursion longer than `--timeout`) is closed and the query is sent a second time on a new connection. | Client keeps one TCP or DoT connection open, asks a fast name, then a name that takes longer than 5 s to resolve. | Unbound gets the same query twice; the client waits about twice the timeout (plus connect) before its SERVFAIL; the first, late answer is discarded. | `T/test_hostile.py:279` covers only the closed-while-idle half. A test with a reused connection and a silent upstream would settle it. |
| 4 | default | likely | `P/pfb_dns_proxy.py:15,647-654,384-404` | `--timeout SECONDS  wait for Unbound before answering SERVFAIL (default 5)` reads as a bound per query. On TCP/DoT it is applied separately to connect, to the 2-byte length and to the body; `drain()` has no timeout at all; a SafeSearch name adds a second full `forward` for the chase; candidate 3 doubles it. | Unbound accepts but trickles, or is slow on both the name and the chase target. | A TCP/DoT client can wait 15 s to 30 s+, holding one of the 128 slots, where the option text says 5. | Sum of the `wait_for` calls on the path. |
| 5 | supported | sure | `P/pfb_dns_proxy.py:334-338,26-28,15` | "silence is a SERVFAIL, as in the module mode" and the `--timeout` text hold only for opcode 0. A non-zero opcode is forwarded unparsed and `forward()`'s `None` is returned as is: the packet is dropped, no SERVFAIL, no "no reply from Unbound" warning. Likewise "every other query is forwarded to Unbound" (module docstring, PR body "Everything else goes to Unbound") excludes QDCOUNT != 1, more than 8 extra records and unparseable questions, which the proxy answers FORMERR itself. | NOTIFY/UPDATE/STATUS packet while Unbound is down or silent. | Client gets no answer and the log shows nothing; statements about uniform failure shape are wrong for these packets. | Direct read; `T/test_frontend_e2e.py:192` tests only the answered case. |
| 6 | supported | likely | `P/pfb_dns_proxy.py:19,32-35,433-456`; `P/pfb_upstream_observer.py:93-94` | `serve_observer`: "mode 0600, so only its owner (the user Unbound runs as) can report". The owner is whoever the proxy runs as. `--user` defaults to "keep it" (root); then the socket is root-owned 0600 and Unbound's worker (user `unbound`) gets EACCES on `sendto`, which the observer swallows as "the proxy is not listening". Also the socket exists with the umask-derived mode between `bind()` and `chmod()` (pre-walk item 2). | Proxy started without `--user unbound` (the documented default and the docstring's own usage example), Resolver forwarding. | Upstream-block logging silently never works: no error line on either side. The PR claim "Upstream-block logging therefore keeps working" depends on a flag the docstring calls optional. | Settle: run the proxy as root and Unbound as `unbound` and send one report. Tests run both ends as one user. |
| 7 | default | sure | PR body ("The observer relays each raw upstream response"); `P/pfb_dns_proxy.py:30-34,267-291`; `T/test_integration_unbound.py:486-488` | "RAW upstream response" is not what crosses the socket. The observer sends five facts (client, qname, qtype, flags, EDNS options); the proxy rebuilds `shim.DnsMsg(qinfo, flags, [], [], [])`, a response with no records, and `_upstream_report` calls that "the raw response". qclass is dropped (always IN). | Any module logic on the response's records. | Today's `inplace_cb_query_response` reads only flags and options, so output matches. A later module change that looks at answer records (for example a null-address signature) works inside Unbound and silently never fires in proxy mode, while every description says the callback gets the raw response. | Module read at `pfb_unbound.py:3918-3945`. |
| 8 | supported | likely | `P/pfb_dns_proxy.py:37-39,696-704,768`; `P/pfsense_dot.py:102-113`; PR body | "It exits 1 only when no address binds UDP+TCP" and "A DoT configuration error keeps the plain listeners up" are not universal. `server_context` converts only `load_cert_chain` errors; an `OSError` from `tempfile.TemporaryDirectory`, `os.open` or the PEM write (full or read-only `/tmp`) is not a `DotConfigError`, escapes `_dot_setup` and `main()`, and ends the process with a traceback before anything is bound. A failing boot (missing `pfb_unbound.py`, `init_standard()` False) also exits non-zero, after binding. | `/tmp` full on the appliance with Resolver DoT on. | `daemon -r -R 5` relaunches every 5 s with LAN DNS down: exactly the outcome the docstring says the design avoids. | Trace of exception types; settle by making `tempfile.tempdir` unwritable. |
| 9 | latent | likely | `P/pfb_dns_proxy.py:200-227,673` | `ListenError`: "the message names the address and says why". For a `socket.gaierror` (host that is not an address) `exc.errno` is an EAI code and `os.strerror()` of it is unrelated text ("Unknown error -2" on Linux; on FreeBSD EAI_NONAME is 8, which prints "Exec format error" — value from memory). `--port` outside 0..65535 raises `OverflowError`, which is not an `OSError`: traceback, not "exits 1 with the reason". | `--listen lan` or `--port 70000`. PHP filters addresses with `is_ipaddr`, so no caller does it today. | Operator reads a wrong reason, or a traceback under a 5 s relaunch loop. | Settle: `python3 pfb_dns_proxy.py --listen nohost --no-module`. |
| 10 | supported | sure | `P/pfb_dns_proxy.py:48-49,505-513,553-554,567-571,586-588`; `T/test_connection_limits.py:5` | "one log line per burst" / "per flood". The latch is cleared only when the client set (or the in-flight count) reaches exactly zero. With steady traffic it never does, so every later overload is silent. | Resolver with always at least one TCP/DoT client connected, or continuous UDP, hits the cap repeatedly over days. | One warning ever; the operator cannot see later overloads in `dns_proxy.log`. | `T/test_connection_limits.py:221` re-arms only through a full drain. |
| 11 | hostile | likely | `P/unbound_shim.py:4,168-181`; `P/dnswire.py:131-140`; `P/pfb_dns_proxy.py:97` | "Behaviour mirrors Unbound 1.2x" is false for `qname_str`. Source: pythonmod's `qname_str` is `dname_str()`, which prints every byte other than alphanumerics, `-`, `_`, `*` as `?`. The shim prints 0x21..0x7E literally (comma, quote, `<`, `|`, `/`), `\.` and `\\`, and other bytes as `\DDD`. `MAX_REPORT_QNAME`'s comment ("every byte escaped as \DDD") describes the shim, not what the observer receives from Unbound. | A client queries a name with punctuation or control bytes in a label. | The unchanged module now receives characters it never saw inside Unbound in the strings it matches, logs and uses for `python_control`; log rows and decisions for such names differ from the in-Unbound behaviour the PR says is preserved. Whether any writer is injectable was not probed. | Settle: same query through Unbound+module and through the proxy, compare `dnsbl.log`/`dns_reply.log`. |
| 12 | default | sure | PR body "Evidence" | Verification statements are not reproducible at this head. "`run-gates.sh --diff origin/devel` at `7d2b3b7fa`: GATES: PASS" names a commit that is not the reviewed head `8ce115ea`. The smoke, UI and DNS Redirect results are RUN_IDs with no artefact in the repository (the redirect probe is "not committed"). "Every step ... has a red→green proof", "7-model review", "gate records map each one" point outside the checkout. | Reviewer relies on the Evidence section. | The gate result covers an older tree; nothing in the repository shows the head passed. The smoke file does exist and has 16 tests, matching the count. | Snapshot has no history, so the distance between the two commits could not be measured. |
| 13 | default | likely | `T/test_integration_unbound.py:43-48,504`; PR body | "observed inside the same Unbound 1.26.1" next to an image built from `debian:trixie-slim` with an unpinned `apt-get install unbound` (trixie ships 1.22.x, from memory), cached under a fixed local tag, while the PR's target is Unbound 1.24.2. The file's own docstring calls these tests "the evidence" that Unbound accepts the header and applies ACL and logging to the real client. | CI or a developer builds the image. | The pinned signatures and the "Unbound hides the upstream signals" premise are evidenced on whatever version the cached image holds, which is neither the version named in the comment nor the one on pfSense. | Settle: `docker run --rm pfb-dns-frontend-unbound:trixie-py unbound -V`. |
| 14 | default | suspicion | PR body; `P/pfb_dns_proxy.py:30-31`; `P/pfb_upstream_observer.py:9-10`; `T/test_integration_unbound.py:655-673` | "Unbound never relays upstream EDE and forces RA=1/AA=0 on its replies" / "rewrites every reply". The pinning test covers two NXDOMAIN verdicts, one forward zone, default configuration (`ede:` unset). "Every reply ... AA clear" is not true of Unbound in general (local-zone and auth-zone answers carry AA). | pfSense configuration with `ede: yes`, or other reply classes. | If any configuration relays the signals, the stated reason for the observer is wrong there; no user-visible defect follows by itself. | Settle: repeat the test with `ede: yes` and with a NOERROR/EDE verdict. |
| 15 | default | likely | `T/test_privilege_drop.py:34-36,206,254` | The only tests that perform a real `setgroups/setgid/setuid` and check file ownership are `skipif(os.geteuid() != 0)`. On a non-root runner the claim "binds, then drops root to `unbound`, then boots the module ... every file it creates belongs to NAME" rests on the test that replaces all three calls with recorders. | CI as an unprivileged user. | A regression in the real drop (wrong order of the three calls, a file created before the drop) passes CI. Whether `tests/skip-allowlist.txt` admits this skip was not checked. | Settle: CI log for these four test ids. |
| 16 | default | sure | `T/test_frontend_e2e.py:3`; `T/test_safesearch.py:5`; `T/test_no_module.py:3` | "test_integration_unbound.py runs the same flows against a real Unbound". It runs a subset: no noAAAA, `python_control`, non-query opcode, FORMERR, SERVFAIL or silent chase, AAAA chase, `www` variant, blocked chase target, caps. | Reader assumes real-Unbound coverage. | Those flows are evidenced against `FakeUnbound` only. | Compared test lists. |
| 17 | default | sure | `T/test_dnswire.py:1,23-38,56-72,161-164` | "Packets are hand-built so the codec is not graded against itself." `_response()` is built with `dnswire.rr_from_text` and `dnswire.encode`; the round-trip test and all `len(_response())` truncation cases grade the parser against the encoder's own output. | An encoder and parser that share a wrong assumption. | Passes. | Only the count of `\xc0\x0c` and two rdata values are independent. |
| 18 | default | likely | `T/test_connection_limits.py:5-6` | "The cap scenarios run against the plain TCP listener and the DoT listener, which share one cap." Each test starts one listener kind on its own `Frontend`; no test has a TCP and a DoT listener on one frontend. | Change the cap to per listener. | Suite stays green while the documented "128 TCP and DoT connections at once" doubles. | The code does share `_clients`; the test text overstates the evidence. |
| 19 | default | sure | `T/test_frontend_e2e.py:95-98` | Test name says the block answer "clears_rd"; the code copies RD from the query (`_answer`, line 258), and the test only sends RD=0. | — | Misleading name; an always-clear mutation passes this test (another test catches it). | — |
| 20 | supported | suspicion | `T/hang_guard.py:4-5,22-23`; `T/test_unbound_clause_shape.py:79-88` | "The alarm covers the test and its function-scoped fixtures, not module-scoped ones (the Docker image build takes minutes)." `_unbound()` in `test_unbound_clause_shape.py` builds the image inside the test body (a context manager, not a module fixture). Second point: the alarm raises `TimeoutError`, which several `except TimeoutError` blocks in the product and helpers would swallow, and the timer is one-shot. | Run `test_unbound_clause_shape.py` alone on a machine without the image; or a hang inside such a `try`. | A 60 s alarm ends a build allowed 900 s; or a hung test is not failed, against "fails with a message instead of stalling the run". | Settle: `docker rmi` the image and run that file alone. |
| 21 | default | suspicion | `T/test_unbound_clause_shape.py:61-76,128-135` | "holds only loopback 5353 and 5354": `_sockets` keeps only rows whose address is exactly 127.0.0.1 or ::1. A listener on `0.0.0.0` or `::` is invisible to the equality. | A clause change that makes Unbound bind a wildcard. | Test stays green while Unbound holds port 53 on every address. PR body "Unbound sockets limited to loopback 5353 and 5354" rests on the smoke test instead. | Filter is needed for outgoing sockets; a port filter would cover both. |
| 22 | default | suspicion | `P/pfb_dns_proxy.py:207-208` | "UDP datagrams wait in the socket until serve_listeners() reads them, so none is lost while the module boots." Only up to the receive buffer (and 100 for the TCP backlog). | Large feed set, boot of many seconds, busy LAN. | Queries beyond the buffer are dropped during every restart; the sentence says none. | Pre-walk item 1 agrees. |
| 23 | supported | sure | `P/pfb_dns_proxy.py:621,350,362` | "out of descriptors: the caller says so once". The caller logs one "no reply from Unbound" warning per query, not once. | Descriptor exhaustion with 512 queries in flight. | Up to hundreds of warning lines per second in a log the PR says is never rotated. | `T/test_hostile.py:179` sends one query, so "one line" is per query. |
| 24 | latent | suspicion | `P/pfb_dns_proxy.py:356-382,414-415` (outside lens) | `relay` is set when MODDONE leaves `return_msg` untouched, also when the state is `MODULE_RESTART_NEXT`. If the upstream reply is a lone CNAME, `_chase_cname` accepts it as "planted", and after the chase `_send` returns the stale upstream bytes instead of the chased message. | A module that restarts without replacing the message. The shipped module always plants a new one. | Client gets the un-chased reply while the module logged the chased one. | — |
| 25 | hostile | suspicion | `P/pfb_dns_proxy.py:95-96`; `P/pfb_upstream_observer.py:92-94` (outside lens) | The size caps (8 options, 8192 hex digits each) admit reports far larger than a FreeBSD Unix datagram may be (`net.local.dgram.maxdgram`, 2048 or 8192 depending on release; from memory). The observer treats EMSGSIZE like "not listening": silent. More than 8 options rejects the whole report instead of truncating. | Upstream that pads or adds options to its block reply. | That upstream block is never logged and nothing says why. | Settle on FreeBSD with a 3 KiB option. |
| 26 | default | suspicion | `P/pfb_dns_proxy.py:130-135,756-762`; `pfblockerng.inc:4067,4089-4091` (outside lens) | Stop is TERM, then KILL at 5 s; `shutdown()` calls the module's `deinit`, which joins three watcher threads with 5 s each. Tests assert exit 0 on SIGTERM only with idle watchers. | A watcher busy in a swap at stop time. | Proxy is killed mid-deinit; stale observer socket and pidfiles are the designed-for case, module state files were not checked. | — |
| 27 | supported | suspicion | PR body "Known limits: Edits while the proxy is on"; `P/pfsense_dot.py:75,84`; `pfblockerng.inc:4040-4043` | The limit lists `active_interface`, `enablessl` and custom options. The proxy also reads the live `unbound/sslcertref`, `unbound/tlsport` and `unbound/port`, which are not snapshotted; "on the saved DoT certificate and port" is therefore the live value at the proxy's last start. | Admin changes the Resolver certificate or TLS port while the proxy is on. | Takes effect on the proxy at its next restart and survives toggle-off; not disclosed either way. | PHP side not traced further. |

## 2. Inventory

Verdict key: **holds** (code read), **assumed** (rests on something not read), **fails** (candidate number).

### Tests (`T/`, reverse path order)

| Statement | Verdict |
|---|---|
| `test_upstream_observer.py` header: observer "hands the raw facts"; both ends covered without real Unbound | holds |
| `..._registers_the_upstream_response_callback_and_nothing_else` | holds: custom registrar plus `shim.callbacks == {}` catches any other registration |
| `..._sends_the_raw_upstream_facts_in_one_datagram`, `resolution_goes_on_when_the_proxy_is_not_listening`, pass-through, socket-name agreement | holds |
| `..._cannot_describe_resolves_on_and_says_so` | holds for one call; the observer's "once" (`_warned`) is untested |
| Proxy end: logged as the module logs, ordinary response logs nothing, forwarding gate, empty client → 127.0.0.1 | holds (`_client_ip_from_qstate` falls back on a falsy address) |
| Malformed list, "exactly at a size cap is still logged", "warned about once" | holds; boundaries match `<=` in code |
| "socket is private to its owner and gone when the proxy stops" | holds for mode and removal; owner claim → 6 |
| stale socket replaced; non-socket never removed; serve() brings the socket up; serves without it | holds |
| `test_unbound_shim.py`: every expected name provided; constants equal the repo stub | holds (also checked `PKT_*`, `sec_status_*` against 1.24.2 `interface.i`: equal) |
| cache calls are no-ops that remember nothing | holds |
| reply and query_response callback shapes "as pythonmod passes them" | holds (source: `(qstate, response)` plus kwargs) |
| `rrsets` past the end read as None | holds (source `_rrset_rrsets_get`) |
| `from_message`: "EDNS removed, CD cleared" | EDNS holds; CD cleared is in code, no test, Unbound side assumed |
| install/uninstall restore | holds (CWD not restored, as documented) |
| `test_unbound_clause_shape.py`: Docker absence fails, never skips | holds |
| "holds only loopback 5353 and 5354" | fails → 21 |
| `test_safesearch.py`: chase tests, DO bit, baked fallbacks, restart guards, same PROXYv2 header | holds |
| "runs the same flows against a real Unbound" | fails → 16 |
| `test_proxyv2.py`: hand-computed vectors | holds (recomputed all four) |
| `test_privilege_drop.py`: order pinned; unknown/empty user exits 1 before bind; refused drop message | holds |
| real drop and ownership | assumed → 15 |
| `test_no_module.py`: untouched relay, SERVFAIL on silence, FORMERR, QR drop, transports, caps, no observer socket, no module dir needed | holds |
| `test_listen_errors.py`: skip with one line, any position, DoT per address, DoT nowhere, no-certref/missing-cert, none bound exits 1 | holds for EADDRINUSE and EADDRNOTAVAIL; other errors → 9; UDP-only bind failure untested |
| `test_integration_unbound.py`: real-client logging over UDP/TCP/DoT, refused client, CNAME block, SafeSearch, no-module, concurrency pair, signatures, once-per-fetch | holds as written |
| "observed inside the same Unbound 1.26.1" | fails → 13 |
| "Unbound hides the upstream signals" | holds for the two cases tested → 14 |
| `test_hostile.py`: `count^2/2` hops, 127-label name, header-only FORMERR, 8 vs 9 records, QR drop, UDP cap one line, EMFILE one line, never-reading client, idle-closed upstream reopened once, qclass, 14-bit offsets, reply-ID checks | holds (arithmetic recomputed); the "nothing else does" half → 3 |
| per-test alarm | holds for a spinning test → 20 |
| `test_frontend_e2e.py`: block answers, logging, byte-for-byte relay, opcode bypass, failure shapes, callbacks, addressing, CLI defaults | holds; name `clears_rd` → 19; header → 16 |
| `test_dot.py`: tlsport fallback, CA chain, loops, error list, enablessl ignored, private files gone, failed-load cleanup, TLS 1.2/1.3, encrypted key refused without prompt | holds |
| `test_dnswire.py`: "hand-built" | fails → 17; individual tests hold |
| `test_connection_limits.py`: closed unread, re-logged after drain, idle timeout 30 s, slot freed, cap before handshake, handshake holds slot, 10 s deadline, non-TLS client | holds; "share one cap" → 18 |
| `hang_guard.py`, `frontend_helpers.py`, `frontend_constants.py`, `dot_helpers.py`, `conftest.py` docstrings | holds except hang_guard → 20; conftest "byte-identical" is true by symlink |

### Product (`P/`, reverse path order)

| Statement | Verdict |
|---|---|
| `unbound_shim.py`: names injected on `builtins`, module imported unchanged | holds |
| "Behaviour mirrors Unbound 1.2x" | constants, rrsets, callbacks hold; `qname_str` fails → 11 |
| cache and local callbacks not modelled; query_response only from observer reports | holds |
| `util/module.h enum positions` | assumed (memory), consistent with repo stub test |
| `set_return_msg` AA → authoritative | holds (source) |
| `proxyv2.py`: PROXY command, INET/INET6, STREAM/DGRAM, same-family requirement | holds |
| `pfsense_dot.py`: sslcertref, tlsport fallback, enablessl not read, certificate then CA chain | holds; "so is Unbound" assumed (pfSense `unbound.inc` not read) |
| "private (0700) directory of 0600 files that is gone before this returns, however the load ends" | holds for load failures; other failures → 8 |
| passphrase refused, no prompt | holds (CPython re-raises the callback's exception; test confirms) |
| `pfb_upstream_observer.py`: one JSON datagram, relative socket, non-blocking send, answer never changed | holds; "RAW" wording → 7; client is the PROXYv2 client (source: `_addr` is `client_addr`) |
| `pfb_dns_proxy.py` header: standard library only | holds (imports enumerated in all six files) |
| "every other query is forwarded" | fails → 5 |
| `--timeout` | fails → 3, 4, 5 |
| `--user` ordering; unknown name binds nothing | holds |
| "supplementary groups ... set to NAME's" | fails → 2 |
| `--no-module` paragraph | holds in code; unreachable in product → 1; "silence is a SERVFAIL" → 5 |
| Upstream-block paragraph: socket in module dir, stale one replaced, one error line when it cannot be made | holds; "RAW" → 7; "mode 0600" owner → 6 |
| per-address binding, DoT per address | holds |
| "exits 1 only when no address binds" | fails → 8, 9 |
| `--dot` paragraph; no self-signed fallback | holds; "DoT stays off" for every failure → 8 |
| Limits: 128 shared, closed at accept before any handshake byte, handshake holds slot, 512 UDP, 10 s | holds (check and add have no await between them); "one line per burst" → 10 |
| "Python 3.11+" | holds for the API used (`StreamWriter.start_tls`); pfSense's version not checked |
| constants' comments: Unbound tcp-idle-timeout 30 s, asyncio handshake default 60 s, 4 KiB, 4*255 | first two assumed (memory); arithmetic holds; premise of the last → 11 |
| `bind()` "none is lost" | fails → 22 |
| `resolve()`: header checked before parsing, FORMERR header-only, no reflection | holds |
| "the module left Unbound's answer alone: pass its bytes through" | holds for the shipped module (it only sets `rep.security` in place); → 24 |
| `_chase_cname` docstring | holds |
| `_send` "the way mesh_send_reply does" | assumed (memory of `mesh.c`) |
| `_turn_away`, `_tcp_client` docstrings; "Nothing may be awaited before this" | holds |
| `_forward_udp` "says so once" | fails → 23 |
| `_TcpUpstream` retry comment | fails → 3 |
| `serve()` docstring | holds |
| `dnswire.py`: owner-only compression, rdata expanded, pointer rules, 255-octet limit, count pre-check, trailing bytes ignored, five text types | holds; module writes only A, AAAA, CNAME, TXT, SOA (grep of `pfb_unbound.py`) |

### Author's account (PR body, issue #3515) — statements touching the Python part

| Statement | Verdict |
|---|---|
| "Fixes #3515" | fails → 1 |
| standard library only; launched through `pfb_python.sh` | holds (`pfblockerng.inc:4061`) |
| runs shipped `pfb_unbound.py` unchanged with its file channels | holds for import and CWD; byte-identity to base not checkable (no history) |
| caps, cap before handshake, handshake timeout; passphrase refused | holds |
| binds, drops to `unbound`, boots | holds (`--user unbound` in rc) |
| unbindable address skipped; exits only when no plain address binds; DoT error keeps plain up | fails → 8 |
| listens on saved interfaces plus loopback, saved DoT certificate and port | holds for addresses; certificate and port → 27 |
| observer relays each raw upstream response over a 0600 socket; logging keeps working, real client | fails → 6, 7 |
| "Unbound never relays upstream EDE and forces RA=1/AA=0" | → 14 |
| issue: tests for temp-key cleanup, DO bit on the chase, UDP reply-ID check | holds (`test_dot.py:182`, `test_safesearch.py:168`, `test_hostile.py:374,386`) |
| issue: cap TCP/DoT, `ssl_handshake_timeout`, `password=` | holds |
| Evidence section | fails → 12; smoke file has 16 tests (count holds) |
| Known limits: DNSBL before ACL; certificate renewal needs restart | holds |

## 3. Outside my lens

- A CH-class or unusual-type query reaches the module's block logic unfiltered; behaviour not compared with in-Unbound.
- 512 UDP sockets plus 128×2 TCP descriptors against the process descriptor limit was not computed.
- The UDP half of `bind()` sets no `IPV6_V6ONLY`, the TCP half does (`create_server`); matters only for `--listen ::`.
- The SafeSearch chase over UDP does not retry a truncated reply over TCP.

## Not checked

- PHP, rc and UI statements of the PR body beyond the launch line and the `--no-module` grep (out of scope).
- pfSense `unbound.inc` (certificate chain order, `is_port`), `mesh.c`, `module.h`: from memory only.
- Python version shipped by pfSense 2.8.1; FreeBSD EAI and `maxdgram` values.
- No test was run; every "holds" for a test is from reading it.
- Distance between `7d2b3b7fa` and the head; RUN_ID artefacts; review-comment and gate-record claims.
