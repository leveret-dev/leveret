# Test soundness · run A · pfBlockerNG/pfBlockerNG#3517

Static discovery at `8ce115ea7e36968faba216c9769fa5c4b268c29b`. Locations below are relative to `tests/dns_proxy/` unless qualified. Reach describes the **test runner** that meets the scenario.

## Candidates

| ID | Reach / confidence | File:line | Scenario, verdict and evidence |
|---|---|---|---|
| 1 | default / sure | test_privilege_drop.py:254 | A non-root pytest run emits two skips for the new no-module test, one each for nobody and root. Only the two **with-module** IDs appear in `tests/skip-allowlist.txt:80`. The workflow runs the exact-ID checker on the JUnit output at `.github/workflows/test.yml:168`. A successful non-root pytest run therefore fails the CI gate. |
| 2 | supported / sure | conftest.py:44 | All real-boot fixtures install the log recorder or silencer **after** real initialization. In `pfb_unbound.py:1599–1622` initialization opens an absolute host log or conditionally removes it, then checks and may rename three host log files. Changing cwd only isolates relative paths. A machine with pfBlockerNG logs can have its logs changed or boot can fail for a host permission reason. The real-child boot cases do not even install the recorder. |
| 3 | default / sure | conftest.py:44 | Independent of host files, real init calls `pfb_setup_logging` and replaces handlers, level and propagation on process-global named loggers (`pfb_unbound.py:3450`). Deinit stops the listener but does not restore those logger objects. A later test logging to the same name can enqueue to a stopped queue and lose its record. Parent conftest clears a module dictionary, not the global logging registry. |
| 4 | supported / sure | test_privilege_drop.py:187 | Only the top directory and two Python files have explicit modes. Root's umask determines the feed directory, feed, manifest and ini modes. With umask 077 the nobody child cannot read its inputs and the expected null-address reply or count-file check fails despite a correct privilege drop. A private TMPDIR parent likewise prevents traversal even when the child directory is 0777. |
| 5 | supported / sure | test_privilege_drop.py:183 | The privileged test creates a world-writable module directory before copying its files, creating its child process and entering its cleanup block at line 219. A copy, spawn or timer startup failure leaves the directory behind. Even on the protected path `rmtree(ignore_errors=True)` silently accepts cleanup failure. |
| 6 | supported / sure | dot_helpers.py:23 | The “free port” helper and its twin at test_integration_unbound.py:149 release a TCP-only reservation. The number can be taken before the DoT or Docker listener binds, and tells nothing about an existing UDP service. The no-module and privilege tests send to this as a presumed dead UDP upstream. Results include startup failures, unexpected replies and contacting an unrelated service. The DoT startup test's own plain port-zero listener can take the selected port first. |
| 7 | supported / sure | frontend_helpers.py:192 | The fake starts a TCP server on port zero, then binds UDP to its number. On UDP bind failure, async context entry never completes and there is no explicit TCP cleanup. A pre-existing UDP owner makes otherwise healthy networking tests fail and can leave the TCP listener open until collection. The real bind helper closes partially acquired sockets but strict test callers still get the random collision. |
| 8 | supported / sure | frontend_helpers.py:284 | UDP and TCP concurrent helpers acquire several endpoints in comprehensions *before* entering the cleanup block. A second connect/bind failure bypasses cleanup of the first. The same acquisition order occurs when connection-limit tests open multiple held clients before their finally. A failing run can leave transports and produce secondary resource warnings. |
| 9 | default / sure | test_hostile.py:90 | A single wall-clock sample must finish under 50 ms, including construction of the input in the pointer case. Scheduling pauses, coverage or contention count against the parser. Correct code can fail both this test and the query-count parametrization at line 114 without taking extra parser steps. |
| 10 | default / sure | test_integration_unbound.py:218 | A 300 ms authoritative delay is the only evidence two requests overlap. Both replies and both receipt logs can be correct even when the second request reaches Unbound after the first completed and warmed the cache. Both transport variants then pass a serial execution as a concurrent one. TCP connection order is also expressly unconstrained by its client helper. |
| 11 | default / likely | test_connection_limits.py:253 | The idle client gets only 200 ms to stay alive while a second client connects. A scheduler delay lets the first slot expire before the next handshake or accept. The correct server then serves the second connection. The unlabelled completion queue can also consume the idle client's completion as if it were the refused handler's. The UDP burst test at test_hostile.py:156 likewise assumes all ten datagrams are processed before a 300 ms request timeout. |
| 12 | default / sure | frontend_helpers.py:332 | The child-kill timer runs from Popen through the entire yielded scenario. Slow startup leaves less time to query and terminate, even when each operation meets its own timeout. The no-module tests intentionally wait for an upstream timeout (default 5 s) under this 10 s lifetime. SIGKILL, EOF or a client timeout can be reported against a healthy proxy. The encrypted-key and privilege subprocess tests repeat this timer pattern. |
| 13 | supported / sure | hang_guard.py:26 | Installing ITIMER_REAL replaces any previous remaining time **and interval**. Teardown disarms it and restores only the signal handler. A containing runner's one-shot or periodic timer silently disappears after the first DNS proxy test. |
| 14 | supported / likely | hang_guard.py:25 | The alarm raises ordinary TimeoutError and fires only once. If it lands inside a broad exception handler in the code under test, the exception can be consumed and the guard cannot fire again. The synthetic tight-loop child establishes only the uncaught case. The environment also permits zero (disables the timer), and an invalid interval can raise after replacing the handler but before registering its finally. |
| 15 | supported / sure | test_upstream_observer.py:88 | Several tests bind an absolute tmp_path socket name. A long TMPDIR or basetemp exceeds the AF_UNIX pathname limit even though the shipped observer binds a short relative name. Socket permission, stale-socket and integration observer tests can fail at bind before exercising their scenario. Closing the raw test receiver also leaves its pathname until pytest temp retention removes it. |
| 16 | supported / sure | test_listen_errors.py:102 | The fixture assumes 203.0.113.9 cannot bind. A Linux runner with that address assigned or nonlocal bind enabled can bind it, changing the expected listener set or causing the “none bound” process test to wait for its 60 s timeout. The busy-port fixture separately reserves only .2 TCP and assumes .1 TCP/UDP are free on that number. |
| 17 | default / sure | test_integration_unbound.py:178 | Warm runs trust any local image under a fixed tag. Cold runs install the then-current Debian packages from a floating base. Two checkouts can exercise different Unbound versions under identical test IDs, particularly in tests asserting the resolver rewrites upstream replies. Both Docker suites leave the image in the daemon, so earlier runs influence subsequent ones. |
| 18 | supported / sure | test_integration_unbound.py:183 | Once the authority thread is started, config staging, Docker startup and LogTail construction still precede the finally. A config error leaks the thread and sockets, a Docker CLI timeout can orphan a container, and a log follower failure can leave both alive. Teardown ignores a nonzero docker rm, and a timeout from rm skips tail and authority cleanup. The clause-shape container has the same gap at test_unbound_clause_shape.py:98. |
| 19 | supported / sure | test_unbound_clause_shape.py:75 | The socket census silently discards every address except two exact loopbacks. If both expected listeners and an extra wildcard listener exist on another port (including 53), equality of the filtered set still passes. The claimed free loopback service can be unavailable. A failed docker exec at line 70 is also treated as an empty table, hiding the actual diagnostic. |
| 20 | supported / sure | test_integration_unbound.py:191 | Docker uses host networking and a client-side directory as a daemon-side bind mount. A valid remote Docker context uses a different host loopback and filesystem. A version probe can succeed, then the suite fails to see the file, proxy or authority. The isolated clause-shape tests also assume the daemon can mount the local checkout's temporary file. |
| 21 | supported / likely | test_integration_unbound.py:258 | The log mark measures lines drained by a local subprocess, not the daemon's current position. Several tests reuse the same client/name pair. With delayed log delivery or reordered tests, an older allowed line arriving after mark can satisfy the new ordering barrier. A negative assertion can inspect too short a window, or see an older blocked-name line and fail. Unique sentinel cases do not have this ambiguity. |
| 22 | supported / sure | conftest.py:60 | CSV, bypass and forwarding setup are siblings of booted, although each must finish before boot reads its input. A test or autouse fixture requesting booted first can cause pytest to cache the already-initialized module; requesting ss_booted, gp_booted or fwd_booted then edits disk too late. Results depend on fixture traversal. Current function signatures typically request only the specialized fixture. |
| 23 | supported / likely | test_privilege_drop.py:169 | Interpreter probe changes user but does not clear supplementary groups or set the target primary group like the proxy does. It can select an interpreter or library tree accessible only via an inherited group. Conversely an older fallback interpreter can pass the handful of stdlib imports yet lack features used by the shipped proxy. Then privilege tests fail before the credentials assertion. |
| 24 | supported / sure | test_dot.py:266 | The TLS 1.3 case leaves the maximum unspecified and assumes negotiation picks exactly 1.3. A system policy that caps TLS at 1.2 produces a successful 1.2 exchange and a false proxy failure. The plain TCP listener fixture at test_connection_limits.py:70 also unconditionally generates/loads a TLS context, so a plain cap test can fail on certificate setup. |
| 25 | default / sure | test_hostile.py:48 | The long question-chain builder encodes offsets in a 14-bit field without checking they still fit. Late questions in the 4,000-question input point back into earlier offsets instead of to their immediate predecessor. The header rejection can pass, but the stated full-length chain was not constructed. |
| 26 | default / sure | test_unbound_shim.py:323 | The install test changes cwd to the intended destination *before* calling install, then asserts the imported module saw that cwd. It would pass if install omitted chdir. The failure test similarly begins inside its destination and cannot distinguish a leftover working directory. |
| 27 | supported / sure | frontend_helpers.py:151 | Exceptions in the fake authority or delayed send occur on background threads. Waiting clients receive timeouts; LogTail also waits its full deadline even if docker logs already exited, because EOF never signals the wait predicate. The primary setup failure can appear as a DNS or missing-log failure. |
| 28 | supported / sure | tests/dns_proxy/conftest.py:17 | Collection prepends the production directory to global sys.path without restoration. This affects even tests outside this directory for the rest of the session. A later top-level import with a colliding name can load the proxy copy. Separately, parent tests/conftest.py injects fake names into builtins; observer tests inject only names exported by the shim without removing the parent's extras, so a missing injected symbol can silently resolve in the test. |
| 29 | supported / sure | test_connection_limits.py:263 | The client returned by the final connect is passed directly to _ask, losing the writer without closing it. The handshake-timeout case at line 372 repeats this. Other connection tests rely on loop shutdown when setup or an assertion fails before reaching explicit closes. StreamWriter finalization may emit ResourceWarning and teardown can depend on collection timing. |
| 30 | default / sure | frontend_helpers.py:160 | FakeAuthoritative retains every delayed Timer until module teardown, including completed timers. RunningUnbound also retains generated verdicts, the authority's entire query list and mutated zone entries. In particular FakeUnbound(AUTHORITATIVE) holds the shared module-level dictionary by reference, so a new authority starts with previously inserted names. UUIDs reduce name collisions but do not undo the state or its cost. |
| 31 | supported / sure | test_frontend_e2e.py:159 | The supposedly representative EDE in the byte-relay fixture has option length zero, hence omits even the two-byte EDE info code. The byte-preservation check works, but describes a malformed option as an ordinary upstream EDE. |
| 32 | supported / likely | test_integration_unbound.py:194 | With docker run --rm, Unbound can exit before docker logs starts. The diagnostic can be “no such container” after a watchdog rather than the original config or bind error. LogTail.close also never explicitly closes its Popen stdout pipe. |
| 33 | latent / sure · outside lens | src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:450 | install saves interpreter state and mutates builtins and sys.path before chdir, outside its restoration block. A missing or inaccessible module directory raises there, leaving state installed; a second in-process attempt raises “shim already installed”. The tested import-error branch occurs later. |

## Inventory and verdicts

The rows below group functions that use the same setup and oracle. The symbol index gives individual source locations, parameters and direct calls for each test, fixture and helper, including local stand-ins. Parameterized cases share their function's row. The columns cover all eight obligations: setup and stand-in (1–2), repeatability and platform (3–4), isolation and release (5–6), test logic and diagnostics (7–8). A numbered exception refers to the candidate above. Runtime-dependent details without independent evidence are marked assumed.

| File | Actual setup and stand-in | Repeatability and platform | Isolation and release | Logic and diagnostics |
|---|---|---|---|---|
| conftest | Symlinks shipped modules, creates feed/manifest/ini, boots real module, then records log calls. Sibling setup ordering has exception 22. | Depends on symlinks, log directory, Python import environment and pytest fixture ordering. | Function-scoped tmp_path, shutdown and monkeypatch cover relative files, stderr and cwd. Exceptions 2, 3, 28. | Certificate generated in a module temp dir. Init failures happen before recorder installation. |
| frontend_constants | Literal client addresses, matching feed/INI/CSV and a list collecting log tuples. | Static values. LogFeed.wait_for checks the predicate with a condition and explicit timeout. | Condition and list per instance, no external resources. | Timeout includes records actually seen. |
| frontend_helpers | Real listeners, framed UDP/TCP clients, in-memory zone, scripted answers, thread-based authority, executable proxy. FakeUnbound is a response table, not a caching or ACL resolver. Its ordinary missing (name,type) returns NXDOMAIN even for an existing name with another type; NODATA needs an explicit empty row. | Shared production codec, loopback aliases, kernel port selection, scheduler, interpreter and signal support. Exceptions 6–12, 27. | Contexts close established sockets, stop normal children and cancel/join authority timers. Exceptions 7, 8, 12, 27, 30. | Client deadlines bound missing replies. Generic timeouts cannot attribute background failures. PROXY header splitting uses the declared length, so tests needing header correctness rely on explicit comparisons or real Unbound. |
| dot_helpers | Creates real temporary EC certificate/key with openssl, builds XML slices and verified TLS clients. Placeholder XML bytes in parse tests never act as certificates. | Requires compatible openssl CLI, system TLS policy, loopback aliases and ports. Exceptions 6, 24. | Keys and trust files live under pytest temp retention. Client finally calls close without waiting for TLS close completion. | Real certificate and hostname verification. A TLS configuration error can surface in tests labelled plain TCP. |
| hang_guard | Installs a process-wide real timer for function-scoped execution. | POSIX main thread and PFB_TEST_TIMEOUT. Exceptions 13, 14. | Restores handler on normal yield teardown, loses old timer. | Raises a duration-bearing TimeoutError. An already consumed signal gives no later failure. |
| test_connection_limits | Instrumented real Frontend, completion queue, real TLS ClientHello, socketless writer double, real TCP/TLS/UDP clients. | Depends on kernel/event-loop scheduling and explicit deadlines. Exceptions 8, 11, 24. | Fixtures/monkeypatch restore overrides and most scenarios stop the frontend. Exceptions 8, 29. | Checks returned IDs, bytes, warnings and handler completion. Bare completion tokens omit client identity. Traceback predicate has positive and negative controls. |
| test_dnswire | Structured headers/records and hand-built vectors, round trips, pointer paths and all truncation cuts. | In memory; stable byte order. Generation of the truncation input also uses the production encoder. | Local immutable inputs and local parse results. | Explicit byte, record and exception comparisons. Truncation parametrization identifies the failing cut. |
| test_dot | XML presence/error/chain variants, real cert context, spies on loading and permissions, encrypted-key subprocess and live exchanges. | OpenSSL settings, Unix modes, client support and wall-clock watchdog. Exceptions 6, 12, 24. | Temp paths, monkeypatch and finally/process contexts. Real boot and key generation inherit shared exceptions. | Checks actual load paths, modes, negotiated version, error text and wire result. No independent proof of all pfSense XML variants. |
| test_frontend_e2e | Booted real filtering module, scripted forwards, deliberate module states, captured rows, live socket clients and CLI parsing. | In-memory response cases deterministic given boot; networking inherits listener dependencies. | Shutdown/monkeypatch cover boot identity, cwd and stderr, with exceptions 2, 3, 28. | Raw byte fixture independent of re-encoding, exception 31. Other cases compare fields, raw relay, actual forwarded queries and captured callback kinds. |
| test_hostile | Crafted inputs, timed resolve, simulated file-descriptor failure, artificially stalled drain, nested pytest, closing and scripted upstreams. | Depends on scheduler, subprocess/plugin environment and clocks; exceptions 9, 11, 14, 25. | tmp_path for nested suite, monkeypatch for asyncio methods, stop in socket scenarios. Shared resource exceptions apply on failure. | Direct wire/rcode/count checks. Nested child must exit 1 and print timeout text. Polling a short reply count without a local deadline falls back to the outer alarm. |
| test_integration_unbound | Docker Unbound with host loopback, fake authority, blocking and forwarding clients, optional real observer. Non-observer config still uses a forward-zone to the fixture authority. | Assumes Linux daemon co-location, cache state, upstream build, socket paths, log arrival and response overlap. Exceptions 6, 10, 15, 17, 20, 21. | Module containers, log process, thread, timers, zone and verdict maps; exceptions 18, 30, 32. | Checks client bytes, denied clients, log rows and fetch counts. Sentinel names improve negative checks. Fixed-name log barriers and concurrency assumptions have exceptions 10 and 21. |
| test_listen_errors | Occupies one concrete address, uses an assumed absent address, captures real serve readiness and skipped-address diagnostics. | Kernel address assignments/nonlocal binding and free sockets, exception 16. | Occupant context, stop event and monkeypatch. Real boot shares 2 and 3. | Checks OS-derived errno strings, usable addresses and DNS replies. Ready helper observes early task exit. |
| test_no_module | Resolves with None and an initialized control module, records boot, exercises sockets, capacity, observer absence and CLI lifecycle. | Dead upstream inferred from released TCP number, real clock and aliases; exceptions 6, 12. | Stop events and monkeypatch. Child is reaped. Captured UDP in-flight count is sampled before shutdown. | Checks raw forwarding, source tuples, boot calls and process exit. The child labelled “forwards” actually observes SERVFAIL; the separate real-Unbound integration test exercises successful forwarding. |
| test_privilege_drop | Order spies simulate credential calls; root-only children actually change credentials and read Linux procfs. | Needs suitable account database, executable interpreter, readable fixtures and Linux procfs. Exceptions 1, 4, 6, 12, 23. | Mocked credentials isolated; real changes isolated to child. Temporary tree exception 5. | Checks all real/effective/saved/fs IDs and groups plus output ownership. Non-root coverage is gated by exact JUnit IDs. |
| test_proxyv2 | Four independent hand-computed byte strings and invalid address/family inputs. | Network-order bytes, no sockets or DNS. | All values local or immutable. | Exact header comparisons include addresses, family, length and ports; raised errors carry pytest context. |
| test_safesearch | CSV-enabled module, canned resolver with NX/NODATA/SERVFAIL/silence overrides, builtins cache-call recorder, live header capture. | Depends on config loading before boot (22) and real sockets for the last case. | Recorder binds after shim installation; uninstall restores saved builtins. Other monkeypatch changes function scoped. | Compares actual questions, EDNS flags, ordered cache calls, answers and fallback. Real Unbound integration separately exercises representative redirects. |
| test_unbound_clause_shape | Extracts literal strings from the PHP test constant, supplies a handwritten preamble, checks the real container's Linux socket tables. The PHP tests also compare that constant with generated configuration. | Docker, Linux procfs, little-endian address spellings and IPv6 enabled. Exceptions 17, 19, 20. | Dedicated network namespace; container lifecycle exceptions 18 and 32. | Compares protocol/address/port tuples; filters wildcard entries before assertion. |
| test_unbound_shim | Uses shipped shim, repo stub, AST-declared injected names, qstate and RR data; install tests write temporary fake modules. | In-memory unless testing import/cwd; actual SWIG equivalence beyond used integration paths assumed. | Clears registry before/after; install/uninstall and monkeypatch restore other globals on tested branches. Exception 33. | Compares explicit fields/flags; cwd assertion exception 26. Retention check counts only top-level built-in lists, dicts and sets, so its “nothing retained” description exceeds the measurement. |
| test_upstream_observer | Loads real script into a locally injected namespace, generates qstate/raw response, exercises forwarding/nonforwarding modules, real Unix datagrams and serve lifecycle. | POSIX paths and limits, short timeouts, shared injected names and specialized fixture setup. Exceptions 15, 22, 28. | Observer fixture closes its socket; receiver path can persist in pytest's retained temp directory. Frontend.stop checks removal in dedicated cases. | Checks actual JSON/CSV facts, limits, warnings, stat modes and ordinary DNS after observer failure. No independent native-SWIG verification of every synthetic input. |

## Outside my lens

Candidate 33 records the production cleanup issue found while tracing the install test.

## Not checked

No tests, Docker containers, live pfSense instances or system mutations were run. This is a static candidate report. Exact runner scheduling, installed Docker/Unbound versions and whether particular host configurations occur on hosted CI remain unverified. No reproduction or exploitation work was performed.

## Symbol index

Each row inherits its file’s obligation verdicts above and the exceptions cited for its own setup or helper. The operations column identifies the first direct calls at that scope. Nested scenario and stand-in functions have separate entries.

### conftest.py

| Line | Symbol | Inputs | Operations or checks |
|---:|---|---|---|
| 21 | `module_dir` | tmp_path | (tmp_path / name).symlink_to, (tmp_path / 'pfb_py_raw').mkdir, (tmp_path / 'pfb_py_raw' / 'feed.txt').write_text, (tmp_path / 'pfb_py_sources.json').write_text, json.dumps, (tmp_path / 'pfb_unbound.ini').write_text |
| 38 | `booted` | module_dir, monkeypatch | monkeypatch.chdir, monkeypatch.setattr, pfb_dns_proxy.boot, str, LogFeed, log.append, Booted, pfb_dns_proxy.shutdown |
| 54 | `safesearch_csv` | module_dir | (module_dir / 'pfb_py_ss.txt').write_text |
| 60 | `ss_booted` | safesearch_csv, booted | field access / literal construction |
| 66 | `bypass_list` | module_dir | ini.write_text, ini.read_text |
| 73 | `gp_booted` | bypass_list, booted | field access / literal construction |
| 79 | `forwarding_ini` | module_dir | ini.write_text, ini.read_text(encoding='utf-8').replace, ini.read_text |
| 86 | `fwd_booted` | forwarding_ini, booted | field access / literal construction |
| 92 | `certificate` | tmp_path_factory | make_certificate, tmp_path_factory.mktemp, pytest.fixture |

### dot_helpers.py

| Line | Symbol | Inputs | Operations or checks |
|---:|---|---|---|
| 23 | `free_port` | — | socket.socket, probe.bind, probe.getsockname |
| 29 | `make_certificate` | directory, name, passphrase | shutil.which, pytest.fail, subprocess.run, str, cert.read_bytes, key.read_bytes |
| 49 | `b64` | data | base64.b64encode(data).decode, base64.b64encode |
| 53 | `cert_element` | refid, crt, prv, caref | ''.join |
| 62 | `ca_element` | refid, crt, caref | field access / literal construction |
| 70 | `config_xml` | enablessl, certref, tlsport, entries, unbound | ''.join |
| 87 | `dot_exchange` | server, wire, trust, source, max_version | ssl.create_default_context, str, asyncio.wait_for, asyncio.open_connection, writer.write, struct.pack, len, writer.drain, struct.unpack, reader.readexactly, writer.get_extra_info, writer.get_extra_info('ssl_object').version |
| 115 | `open_dot` | server, trust, source | ssl.create_default_context, str, asyncio.wait_for, asyncio.open_connection |

### frontend_constants.py

| Line | Symbol | Inputs | Operations or checks |
|---:|---|---|---|
| 57 | `LogFeed` | class | list[tuple[str, str]] |
| 60 | `LogFeed.__init__` | — | super().__init__, super, threading.Condition |
| 64 | `LogFeed.append` | item | super().append, super, self._cond.notify_all |
| 69 | `LogFeed.wait_for` | done, timeout | self._cond.wait_for, done, AssertionError, list |
| 78 | `Booted` | class | local data or helper |

### frontend_helpers.py

| Line | Symbol | Inputs | Operations or checks |
|---:|---|---|---|
| 30 | `build_query` | name, qtype, qid, rd, edns, do | dnswire.make_opt, dnswire.Message, dnswire.Question, dnswire.encode |
| 45 | `_bind_strict` | listen, port, udp | bound.append, pfb_dns_proxy.bind, listener.close |
| 58 | `serve_plain` | frontend, listen, port | frontend.serve_listeners, _bind_strict |
| 63 | `serve_dot` | frontend, listen, port, context | frontend.serve_listeners, _bind_strict |
| 75 | `UpstreamVerdict` | class | local data or helper |
| 87 | `_upstream_reply` | query, verdict | b''.join, struct.pack, len, text.encode, any, dnswire.RR, dnswire.rr_from_text, text.replace, dnswire.encode, dnswire.Message |
| 100 | `FakeUnbound` | class | local data or helper |
| 107 | `FakeUnbound.__init__` | zone | field access / literal construction |
| 112 | `FakeUnbound.answer` | wire | self.queries.append, dnswire.parse, self.verdicts.get, question.name.lower, _upstream_reply, self.zone.get, dnswire.Message, dnswire.rr_from_text, dnswire.encode |
| 124 | `FakeUnbound.__call__` | wire | self.answer |
| 128 | `FakeAuthoritative` | class | local data or helper |
| 135 | `FakeAuthoritative.__init__` | unbound, delay | socket.socket, self.sock.bind, self.sock.getsockname, socket.socketpair, threading.Thread, self._thread.start |
| 146 | `FakeAuthoritative._serve` | — | selectors.DefaultSelector, selector.register, selector.select, self.sock.recvfrom, self.unbound.answer, threading.Timer, self._timers.append, timer.start, self.sock.sendto |
| 163 | `FakeAuthoritative.close` | — | self._wake_write.send, self._thread.join, timer.cancel, timer.join, resource.close |
| 173 | `split_proxy_header` | data | struct.unpack |
| 179 | `FakeProxyUpstream` | class | local data or helper |
| 182 | `FakeProxyUpstream.__init__` | unbound, silent | field access / literal construction |
| 190 | `FakeProxyUpstream.__aenter__` | — | asyncio.get_running_loop, asyncio.start_server, self._tcp.sockets[0].getsockname, loop.create_datagram_endpoint, _UdpUpstream |
| 198 | `FakeProxyUpstream.__aexit__` | — | self._udp.close, self._tcp.close, self._tcp.wait_closed |
| 204 | `FakeProxyUpstream._tcp_client` | reader, writer | reader.readexactly, struct.unpack, self.headers.append, self.unbound.answer, writer.write, struct.pack, len, writer.drain, writer.close |
| 220 | `_UdpUpstream` | class | asyncio.DatagramProtocol |
| 221 | `_UdpUpstream.__init__` | owner | field access / literal construction |
| 225 | `_UdpUpstream.connection_made` | transport | field access / literal construction |
| 228 | `_UdpUpstream.datagram_received` | data, addr | split_proxy_header, self.owner.headers.append, self.transport.sendto, self.owner.unbound.answer |
| 235 | `_OneReply` | class | asyncio.DatagramProtocol |
| 236 | `_OneReply.__init__` | result | field access / literal construction |
| 239 | `_OneReply.datagram_received` | data, addr | self.result.done, self.result.set_result |
| 244 | `udp_exchange` | server, wire, source | asyncio.get_running_loop, loop.create_future, loop.create_datagram_endpoint, _OneReply, transport.sendto, asyncio.wait_for, transport.get_extra_info, transport.close |
| 260 | `tcp_exchange` | server, wire, source | asyncio.wait_for, asyncio.open_connection, writer.write, struct.pack, len, writer.drain, struct.unpack, reader.readexactly, writer.get_extra_info, writer.close |
| 275 | `udp_concurrent` | server, queries | asyncio.get_running_loop, loop.create_future, loop.create_datagram_endpoint, partial, zip, transport.sendto, list, asyncio.wait_for, asyncio.gather, transport.close |
| 295 | `tcp_concurrent` | server, queries | asyncio.wait_for, asyncio.open_connection, zip, writer.write, struct.pack, len, list, asyncio.gather, read_reply, writer.close |
| 305 | `tcp_concurrent.read_reply` | reader | struct.unpack, reader.readexactly |
| 321 | `running_proxy` | argv, interpreter, cwd | str, subprocess.Popen, threading.Timer, watchdog.start, seen.append, re.search, int, match.group, ''.join, child.send_signal, child.wait, watchdog.cancel |

### hang_guard.py

| Line | Symbol | Inputs | Operations or checks |
|---:|---|---|---|
| 19 | `hang_guard` | — | float, os.environ.get, signal.signal, signal.setitimer, pytest.fixture |
| 22 | `hang_guard.on_alarm` | _signum, _frame | TimeoutError |

### test_connection_limits.py

| Line | Symbol | Inputs | Operations or checks |
|---:|---|---|---|
| 33 | `WatchedFrontend` | class | pfb_dns_proxy.Frontend |
| 36 | `WatchedFrontend.__init__` | — | super().__init__, super, asyncio.Queue |
| 40 | `WatchedFrontend._tcp_client` | — | super()._tcp_client, super, self.finished.put_nowait |
| 48 | `Listener` | class | local data or helper |
| 53 | `Listener.start` | frontend | serve_dot, serve_plain |
| 60 | `Listener.connect` | server | open_dot, asyncio.wait_for, asyncio.open_connection |
| 66 | `_listener` | tls, directory, certificate | trust.write_bytes, Listener, pfsense_dot.server_context, pfsense_dot.DotSettings |
| 74 | `listener` | request, tmp_path, certificate | _listener, pytest.fixture |
| 79 | `dot_listener` | tmp_path, certificate | _listener |
| 83 | `_framed` | wire | struct.pack, len |
| 87 | `_ask` | connection, qid, name | writer.write, _framed, build_query, writer.drain, struct.unpack, asyncio.wait_for, reader.readexactly, dnswire.parse |
| 95 | `_until_closed` | reader | asyncio.wait_for, reader.read, pytest.fail, len |
| 108 | `_served` | listener, server, qid | listener.connect, _ask |
| 116 | `_slot_freed` | frontend | asyncio.wait_for, frontend.finished.get, pytest.fail |
| 124 | `_handshake_outcome` | listener, server | listener.connect, writer.close |
| 134 | `_hello_answer` | server | ssl.MemoryBIO, ssl.create_default_context().wrap_bio, ssl.create_default_context, hello.do_handshake, asyncio.wait_for, asyncio.open_connection, writer.write, outgoing.read, _until_closed, writer.close |
| 150 | `_turned_away` | listener, server, frontend | listener.connect, writer.write, _framed, build_query, _until_closed, writer.close, _slot_freed |
| 175 | `_tracebacks_logged` | caplog, stderr | r.getMessage, stderr.splitlines |
| 181 | `_overload_lines` | warnings | str |
| 188 | `test_connections_beyond_the_cap_are_closed_unread_and_the_others_keep_working` | booted, listener, monkeypatch | monkeypatch.setattr, asyncio.run, scenario, len, _overload_lines |
| 194 | `test_connections_beyond_the_cap_are_closed_unread_and_the_others_keep_working.scenario` | — | FakeProxyUpstream, FakeUnbound, WatchedFrontend, listener.start, _served, _turned_away, range, len, _ask, held[0][1].close, frontend.finished.get, reused[1].close |
| 221 | `test_a_new_overload_after_the_clients_drained_is_logged_again` | booted, listener, monkeypatch | monkeypatch.setattr, asyncio.run, scenario |
| 227 | `test_a_new_overload_after_the_clients_drained_is_logged_again.scenario` | — | FakeProxyUpstream, FakeUnbound, WatchedFrontend, listener.start, _served, _turned_away, lines_after_burst.append, len, _overload_lines, held[1].close, frontend.finished.get, frontend.stop |
| 245 | `test_the_default_idle_timeout_is_30_seconds` | — | field access / literal construction |
| 250 | `test_a_client_that_sends_nothing_holds_its_slot_only_until_the_idle_timeout` | booted, listener, monkeypatch | monkeypatch.setattr, asyncio.run, scenario |
| 255 | `test_a_client_that_sends_nothing_holds_its_slot_only_until_the_idle_timeout.scenario` | — | WatchedFrontend, listener.start, listener.connect, _turned_away, _until_closed, frontend.finished.get, _ask, silent_writer.close, frontend.stop |
| 274 | `test_the_tcp_cap_does_not_limit_udp` | booted | dnswire.parse, asyncio.run, scenario, len |
| 275 | `test_the_tcp_cap_does_not_limit_udp.scenario` | — | pfb_dns_proxy.Frontend, serve_plain, udp_exchange, build_query, frontend.stop |
| 287 | `_ResetBeforeTheHandlerRan` | class | local data or helper |
| 290 | `_ResetBeforeTheHandlerRan.__init__` | — | field access / literal construction |
| 293 | `_ResetBeforeTheHandlerRan.get_extra_info` | name, default | field access / literal construction |
| 296 | `_ResetBeforeTheHandlerRan.close` | — | field access / literal construction |
| 300 | `test_a_connection_that_is_gone_before_its_handler_runs_does_not_keep_a_slot` | booted | pfb_dns_proxy.Frontend, _ResetBeforeTheHandlerRan, range, asyncio.run, scenario, set |
| 304 | `test_a_connection_that_is_gone_before_its_handler_runs_does_not_keep_a_slot.scenario` | — | frontend._tcp_client, asyncio.StreamReader |
| 316 | `test_a_dot_client_over_the_cap_is_refused_during_its_handshake_and_sent_no_handshake_bytes` | booted, dot_listener, monkeypatch | monkeypatch.setattr, asyncio.run, scenario |
| 321 | `test_a_dot_client_over_the_cap_is_refused_during_its_handshake_and_sent_no_handshake_bytes.scenario` | — | FakeProxyUpstream, FakeUnbound, WatchedFrontend, dot_listener.start, _served, _handshake_outcome, _hello_answer, len, writer.close, frontend.stop |
| 338 | `test_a_dot_client_still_in_its_handshake_holds_a_slot` | booted, dot_listener | asyncio.run, scenario |
| 339 | `test_a_dot_client_still_in_its_handshake_holds_a_slot.scenario` | — | WatchedFrontend, dot_listener.start, asyncio.wait_for, asyncio.open_connection, _handshake_outcome, stalled.close, frontend.stop |
| 356 | `test_the_default_handshake_deadline_is_10_seconds` | — | field access / literal construction |
| 360 | `test_a_dot_client_that_never_sends_a_hello_is_disconnected_at_the_handshake_timeout_and_its_slot_is_freed` | booted, dot_listener, monkeypatch | monkeypatch.setattr, asyncio.run, scenario |
| 365 | `test_a_dot_client_that_never_sends_a_hello_is_disconnected_at_the_handshake_timeout_and_its_slot_is_freed.scenario` | — | WatchedFrontend, dot_listener.start, asyncio.wait_for, asyncio.open_connection, _until_closed, _slot_freed, _ask, dot_listener.connect, writer.close, frontend.stop |
| 381 | `test_a_non_tls_client_is_dropped_without_a_traceback_and_the_next_client_is_served` | booted, certificate, tmp_path, caplog, capfd | caplog.set_level, trust.write_bytes, asyncio.run, scenario, dnswire.parse, _tracebacks_logged, capfd.readouterr |
| 392 | `test_a_non_tls_client_is_dropped_without_a_traceback_and_the_next_client_is_served.scenario` | — | WatchedFrontend, pfsense_dot.server_context, pfsense_dot.DotSettings, serve_dot, asyncio.wait_for, asyncio.open_connection, writer.write, _until_closed, dot_exchange, build_query, writer.close, frontend.stop |
| 415 | `_a_real_traceback` | — | RuntimeError, traceback.format_exc |
| 423 | `test_the_traceback_predicate_flags_a_log_that_has_one` | channel, caplog, capfd | caplog.set_level, _a_real_traceback, logging.getLogger('asyncio').error, logging.getLogger, RuntimeError, logging.getLogger('asyncio').exception, shim.log_err, _tracebacks_logged, capfd.readouterr, pytest.mark.parametrize |
| 441 | `test_the_traceback_predicate_passes_a_log_without_one` | caplog, capfd | caplog.set_level, logging.getLogger('asyncio').info, logging.getLogger, shim.log_warn, _tracebacks_logged, capfd.readouterr |

### test_dnswire.py

| Line | Symbol | Inputs | Operations or checks |
|---:|---|---|---|
| 15 | `_hdr` | qd, an, ns, ar, flags, qid | struct.pack |
| 19 | `_rr` | owner, rtype, rdata, ttl | struct.pack, len |
| 23 | `_response` | — | Message, Question, dnswire.rr_from_text, dnswire.encode |
| 44 | `test_encode_query_matches_hand_built_bytes` | — | Message, Question, dnswire.encode, _hdr |
| 49 | `test_parse_hand_built_query` | — | dnswire.parse, _hdr, Question |
| 56 | `test_response_round_trips_and_compresses_owner_names` | — | _response, wire.count, dnswire.parse, RR, bytes, dnswire.encode |
| 75 | `test_parse_expands_compression_pointers_inside_rdata` | — | struct.pack, _rr, dnswire.parse, _hdr |
| 89 | `test_parse_keeps_rdata_of_types_that_may_not_be_compressed` | — | struct.pack, dnswire.parse, _hdr, _rr |
| 95 | `test_parse_ignores_bytes_after_the_last_record` | — | dnswire.parse, _hdr, len |
| 100 | `test_names_round_trip_escaped_labels` | — | dnswire.encode_name, dnswire.parse, _hdr |
| 109 | `test_opt_record_marks_edns_and_carries_the_do_bit` | — | dnswire.make_opt, dnswire.encode, Message, Question, dnswire.parse |
| 133 | `test_rr_from_text_builds_the_wire_rdata` | text, rtype, rdata | dnswire.rr_from_text, text.split, int, pytest.mark.parametrize, bytes, struct.pack |
| 153 | `test_rr_from_text_rejects_what_it_cannot_encode` | text | pytest.raises, dnswire.rr_from_text, pytest.mark.parametrize |
| 162 | `test_every_truncation_of_a_valid_response_is_rejected` | cut | pytest.raises, dnswire.parse, _response, pytest.mark.parametrize, range, len |
| 167 | `test_pointer_to_itself_is_rejected` | — | pytest.raises, dnswire.parse, _hdr |
| 172 | `test_forward_pointer_is_rejected` | — | pytest.raises, dnswire.parse, _hdr |
| 177 | `test_two_pointers_aimed_at_each_other_are_rejected` | — | _hdr, pytest.raises, dnswire.parse |
| 184 | `test_truncated_pointer_is_rejected` | — | pytest.raises, dnswire.parse, _hdr |
| 190 | `test_label_longer_than_63_or_reserved_type_is_rejected` | length_octet | _hdr, bytes, pytest.raises, dnswire.parse, pytest.mark.parametrize |
| 197 | `test_encoding_a_label_longer_than_63_is_rejected` | — | pytest.raises, dnswire.encode_name |
| 202 | `test_name_of_255_octets_is_accepted_and_256_is_not` | — | dnswire.parse, _hdr, pytest.raises, dnswire.encode_name |
| 211 | `test_empty_label_in_the_middle_of_a_name_is_rejected` | — | pytest.raises, dnswire.encode_name |
| 216 | `test_question_count_zero_parses_to_no_questions` | — | dnswire.parse, _hdr |
| 221 | `test_header_counts_larger_than_the_packet_are_rejected_before_parsing` | — | pytest.raises, dnswire.parse, _hdr |
| 226 | `test_header_shorter_than_twelve_bytes_is_rejected` | — | pytest.raises, dnswire.parse |
| 231 | `test_rdlength_beyond_the_packet_is_rejected` | — | _hdr, struct.pack, pytest.raises, dnswire.parse |
| 237 | `test_name_inside_rdata_that_runs_past_rdlength_is_rejected` | — | _hdr, struct.pack, pytest.raises, dnswire.parse |

### test_dot.py

| Line | Symbol | Inputs | Operations or checks |
|---:|---|---|---|
| 47 | `_write_config` | tmp_path, entries | cert_element, b64, path.write_text, config_xml |
| 59 | `test_enabled_resolver_gives_its_port_certificate_and_key` | tmp_path | pfsense_dot.read_settings, _write_config |
| 68 | `test_tls_port_is_pfsenses_tlsport_and_falls_back_to_853_when_it_is_not_a_port` | tmp_path, tlsport, expected | pfsense_dot.read_settings, _write_config, pytest.mark.parametrize |
| 74 | `test_the_ca_chain_follows_the_certificate_as_unbound_is_given_it` | tmp_path | cert_element, b64, ca_element, pfsense_dot.read_settings, _write_config, b'\n'.join |
| 84 | `test_a_ca_chain_that_loops_or_breaks_ends_instead_of_hanging` | tmp_path | cert_element, b64, ca_element, pfsense_dot.read_settings, _write_config, b'\n'.join |
| 116 | `test_a_resolver_that_cannot_serve_dot_is_a_clear_error` | tmp_path, kwargs, message | kwargs.setdefault, _write_config, pytest.raises, pfsense_dot.read_settings, str, pytest.mark.parametrize, pytest.param, cert_element, b64, ca_element |
| 126 | `test_the_resolvers_own_dot_switch_does_not_decide_whether_dot_is_served` | tmp_path | off.mkdir, on.mkdir, _write_config, without_switch.read_text, with_switch.read_text, pfsense_dot.read_settings |
| 140 | `test_a_missing_or_malformed_config_is_a_clear_error` | tmp_path | pytest.raises, re.escape, str, pfsense_dot.read_settings, broken.write_text |
| 152 | `test_the_context_is_loaded_from_private_files_that_do_not_outlive_it` | certificate, monkeypatch | monkeypatch.setattr, pfsense_dot.server_context, pfsense_dot.DotSettings, p.exists, paths[0].parent.exists |
| 159 | `test_the_context_is_loaded_from_private_files_that_do_not_outlive_it.spy` | certfile, keyfile, password | Path, paths.extend, seen.append, tuple, stat.S_IMODE, os.stat, real |
| 173 | `test_a_certificate_that_does_not_load_is_a_clear_error` | certificate | pfsense_dot.DotSettings, pytest.raises, pfsense_dot.server_context |
| 183 | `test_the_temporary_key_files_are_gone_after_a_failed_load` | tmp_path, monkeypatch, key_kind | scratch.mkdir, monkeypatch.setattr, str, keys.mkdir, pfsense_dot.DotSettings, make_certificate, pytest.raises, pfsense_dot.server_context, name.startswith, list, scratch.iterdir, pytest.mark.parametrize |
| 199 | `test_the_temporary_key_files_are_gone_after_a_failed_load.refuse` | — | OSError |
| 202 | `test_the_temporary_key_files_are_gone_after_a_failed_load.spy` | certfile, keyfile, password | during_load.append, sorted, scratch.iterdir, real |
| 216 | `test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address` | module_dir, tmp_path, certificate, monkeypatch | trust.write_bytes, free_port, _write_config, cert_element, b64, monkeypatch.chdir, monkeypatch.setattr, asyncio.run, scenario, dnswire.parse, FakeUnbound(ZONE).answer, FakeUnbound |
| 230 | `test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address.boot_without_log_files` | directory | real_boot, monkeypatch.setattr |
| 237 | `test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address.scenario` | — | FakeProxyUpstream, FakeUnbound, pfb_dns_proxy.parse_args, str, asyncio.Event, asyncio.get_running_loop().create_future, asyncio.get_running_loop, asyncio.create_task, pfb_dns_proxy.serve, asyncio.wait_for, dot_exchange, build_query |
| 268 | `test_tls_1_2_and_1_3_clients_are_both_served` | booted, tmp_path, certificate, max_version, negotiated | trust.write_bytes, asyncio.run, scenario, dnswire.parse, pytest.mark.parametrize |
| 275 | `test_tls_1_2_and_1_3_clients_are_both_served.scenario` | — | pfb_dns_proxy.Frontend, serve_dot, pfsense_dot.server_context, pfsense_dot.DotSettings, dot_exchange, build_query, frontend.stop |
| 293 | `test_cli_dot_options_default_to_off_and_pfsenses_config_path` | — | pfb_dns_proxy.parse_args |
| 300 | `test_an_encrypted_private_key_is_refused_without_prompting_and_plain_dns_keeps_serving` | module_dir, tmp_path | keys.mkdir, make_certificate, _write_config, cert_element, b64, str, subprocess.Popen, threading.Timer, watchdog.start, seen.append, re.search, int |

### test_frontend_e2e.py

| Line | Symbol | Inputs | Operations or checks |
|---:|---|---|---|
| 49 | `_resolve` | booted, wire, forward, client | pfb_dns_proxy.Frontend, asyncio.run, frontend.resolve |
| 54 | `_answers` | reply | field access / literal construction |
| 58 | `_log_rows` | booted, name | next, csv.reader, log.endswith |
| 65 | `test_blocked_name_gets_the_block_answer_and_never_reaches_unbound` | booted | FakeUnbound, build_query, dnswire.parse, _resolve, _answers |
| 79 | `test_blocked_aaaa_gets_the_ipv6_block_address` | booted | dnswire.parse, _resolve, build_query, FakeUnbound, ipaddress.IPv6Address |
| 86 | `test_blocked_type_without_an_address_gets_nodata_with_soa` | booted | FakeUnbound, dnswire.parse, _resolve, build_query, reply.authority[0].rdata.startswith |
| 95 | `test_block_answer_keeps_the_client_case_clears_rd_and_echoes_edns` | booted | build_query, dnswire.parse, _resolve, FakeUnbound |
| 104 | `test_block_is_logged_with_the_feed_and_the_client_address` | booted | _resolve, build_query, FakeUnbound, _log_rows |
| 111 | `test_noaaaa_answer_is_nodata_and_fires_the_reply_callback` | booted, monkeypatch | monkeypatch.setitem, FakeUnbound, dnswire.parse, _resolve, build_query |
| 115 | `test_noaaaa_answer_is_nodata_and_fires_the_reply_callback.spy` | qinfo, qstate, rep, rcode, edns, opts, region | calls.append, real |
| 127 | `test_python_control_txt_answer_round_trips_through_the_codec` | booted | dnswire.parse, _resolve, build_query, _answers, bytes, len, text.encode |
| 139 | `test_allowed_name_is_forwarded_and_the_reply_relayed_byte_for_byte` | booted | FakeUnbound, build_query, _resolve, FakeUnbound(ZONE).answer, _answers, dnswire.parse, bytes, _log_rows |
| 149 | `test_unbound_reply_is_relayed_byte_for_byte_even_where_our_encoder_would_differ` | booted | struct.pack, bytes, _resolve, build_query |
| 163 | `test_unbound_reply_is_relayed_byte_for_byte_even_where_our_encoder_would_differ.forward` | _wire | field access / literal construction |
| 169 | `test_forwarded_reply_is_logged_against_the_client_not_the_proxy` | booted | _resolve, build_query, FakeUnbound, _log_rows |
| 176 | `test_cname_chain_reaching_a_blocked_name_gets_the_block_answer` | booted | FakeUnbound, build_query, _resolve, FakeUnbound(ZONE).answer, _answers, dnswire.parse, _log_rows |
| 187 | `test_cname_chain_to_an_allowed_name_is_relayed_unchanged` | booted | build_query, _resolve, FakeUnbound, FakeUnbound(ZONE).answer |
| 192 | `test_non_query_opcode_bypasses_the_module_and_goes_to_unbound` | booted | struct.pack, _resolve |
| 195 | `test_non_query_opcode_bypasses_the_module_and_goes_to_unbound.forward` | wire | seen.append |
| 208 | `test_header_only_query_without_a_question_gets_formerr` | booted | struct.pack, dnswire.parse, _resolve, FakeUnbound |
| 214 | `test_query_with_a_broken_question_gets_formerr` | booted | struct.pack, dnswire.parse, _resolve, FakeUnbound |
| 219 | `test_packets_that_are_not_queries_are_dropped` | booted | FakeUnbound, FakeUnbound(ZONE).answer, build_query, _resolve |
| 227 | `test_unbound_not_answering_gives_servfail` | booted | build_query, dnswire.parse, _resolve |
| 228 | `test_unbound_not_answering_gives_servfail.silent` | _wire | field access / literal construction |
| 236 | `test_refused_reply_without_a_question_section_is_relayed_and_logged_as_refused` | booted | struct.pack, _resolve, build_query, _log_rows |
| 240 | `test_refused_reply_without_a_question_section_is_relayed_and_logged_as_refused.forward` | _wire | field access / literal construction |
| 248 | `test_unparseable_unbound_reply_gives_servfail` | booted | dnswire.parse, _resolve, build_query |
| 249 | `test_unparseable_unbound_reply_gives_servfail.garbage` | _wire | field access / literal construction |
| 255 | `test_module_exception_gives_servfail` | booted, monkeypatch | monkeypatch.setattr, FakeUnbound, dnswire.parse, _resolve, build_query |
| 256 | `test_module_exception_gives_servfail.explode` | — | RuntimeError |
| 265 | `test_module_error_state_gives_servfail` | booted, monkeypatch | monkeypatch.setattr, dnswire.parse, _resolve, build_query, FakeUnbound |
| 266 | `test_module_error_state_gives_servfail.fail` | id, event, qstate, qdata | field access / literal construction |
| 274 | `test_restart_next_without_a_planted_cname_referral_gives_servfail` | booted, monkeypatch | monkeypatch.setattr, dnswire.parse, _resolve, build_query, FakeUnbound |
| 277 | `test_restart_next_without_a_planted_cname_referral_gives_servfail.restart` | id, event, qstate, qdata | field access / literal construction |
| 285 | `test_nxdomain_return_rcode_is_a_bare_nxdomain_even_when_unbound_found_records` | booted, monkeypatch | monkeypatch.setattr, dnswire.parse, _resolve, build_query, FakeUnbound |
| 290 | `test_nxdomain_return_rcode_is_a_bare_nxdomain_even_when_unbound_found_records.nxdomain_block` | id, event, qstate, qdata | real |
| 302 | `test_finished_without_any_message_is_servfail` | booted, monkeypatch | monkeypatch.setattr, dnswire.parse, _resolve, build_query, FakeUnbound |
| 303 | `test_finished_without_any_message_is_servfail.finish_empty` | id, event, qstate, qdata | field access / literal construction |
| 311 | `test_servfail_goes_to_the_servfail_callback_not_the_reply_callback` | booted, monkeypatch | monkeypatch.setitem, recorder, _resolve, build_query |
| 316 | `test_servfail_goes_to_the_servfail_callback_not_the_reply_callback.recorder` | kind | field access / literal construction |
| 317 | `test_servfail_goes_to_the_servfail_callback_not_the_reply_callback.recorder.record` | — | kinds.append |
| 326 | `test_servfail_goes_to_the_servfail_callback_not_the_reply_callback.silent` | _wire | field access / literal construction |
| 346 | `test_proxy_endpoints_share_one_family_and_drop_scope_ids` | client, local, expected | pfb_dns_proxy.proxy_endpoints, pytest.mark.parametrize |
| 352 | `test_shutdown_gives_back_the_stderr_init_standard_replaced` | module_dir, monkeypatch | monkeypatch.chdir, monkeypatch.setattr, pfb_dns_proxy.boot, str, pfb_dns_proxy.shutdown |
| 367 | `test_module_without_a_log_dir_gets_a_stderr_sink_instead_of_recursing` | monkeypatch, tmp_path | monkeypatch.setattr, str, pfb_dns_proxy.ensure_stderr_sink, getattr |
| 384 | `test_parse_hostport_handles_ipv4_ipv6_and_rejects_garbage` | — | pfb_dns_proxy.parse_hostport, pytest.raises |
| 392 | `test_cli_defaults_match_the_documented_contract` | — | pfb_dns_proxy.parse_args |
| 402 | `test_udp_and_tcp_listeners_block_locally_and_forward_with_a_proxyv2_header` | booted | FakeUnbound, asyncio.run, scenario, _answers, dnswire.parse, FakeUnbound(ZONE).answer, build_query, proxyv2.header |
| 405 | `test_udp_and_tcp_listeners_block_locally_and_forward_with_a_proxyv2_header.scenario` | — | FakeProxyUpstream, pfb_dns_proxy.Frontend, serve_plain, SimpleNamespace, udp_exchange, build_query, tcp_exchange, list, frontend.stop |
| 433 | `test_tcp_client_connection_reuses_one_upstream_connection_and_header` | booted | asyncio.run, scenario, dnswire.parse, len |
| 434 | `test_tcp_client_connection_reuses_one_upstream_connection_and_header.scenario` | — | FakeProxyUpstream, FakeUnbound, pfb_dns_proxy.Frontend, serve_plain, asyncio.open_connection, build_query, writer.write, struct.pack, len, struct.unpack, asyncio.wait_for, reader.readexactly |
| 456 | `test_udp_query_unanswered_by_unbound_gets_servfail` | booted | dnswire.parse, asyncio.run, scenario |
| 457 | `test_udp_query_unanswered_by_unbound_gets_servfail.scenario` | — | FakeProxyUpstream, FakeUnbound, pfb_dns_proxy.Frontend, serve_plain, udp_exchange, build_query, frontend.stop |
| 470 | `test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down` | module_dir, monkeypatch | monkeypatch.chdir, monkeypatch.setattr, sys.modules.get, pfb_dns_proxy.parse_args, str, asyncio.run, scenario, _answers, dnswire.parse |
| 479 | `test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down.boot_without_log_files` | directory | real_boot, booted_modules.append, monkeypatch.setattr |
| 490 | `test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down.scenario` | — | asyncio.Event, asyncio.get_running_loop().create_future, asyncio.get_running_loop, asyncio.create_task, pfb_dns_proxy.serve, asyncio.wait_for, udp_exchange, build_query, stop.set |

### test_hostile.py

| Line | Symbol | Inputs | Operations or checks |
|---:|---|---|---|
| 41 | `_hdr` | qd, an, ns, ar, flags, qid | struct.pack |
| 45 | `_null_rr` | owner | struct.pack |
| 49 | `_chain_of_questions` | count | bytearray, _hdr, range, len, struct.pack, bytes |
| 60 | `_wide_name_questions` | count | _hdr |
| 65 | `_pointer_chain_rrs` | count | bytearray, _hdr, range, len, _null_rr, struct.pack, bytes |
| 76 | `_resolve_timed` | booted, wire, forward | asyncio.run, scenario |
| 77 | `_resolve_timed.scenario` | — | pfb_dns_proxy.Frontend, time.perf_counter, frontend.resolve, FakeUnbound |
| 89 | `test_a_chain_of_200_compression_pointers_is_rejected_in_milliseconds` | — | time.perf_counter, pytest.raises, dnswire.parse, _pointer_chain_rrs |
| 96 | `test_a_chain_of_100_compression_pointers_is_still_a_name` | — | dnswire.parse, _pointer_chain_rrs |
| 106 | `test_a_query_without_exactly_one_question_gets_a_header_only_formerr_without_being_parsed` | booted, bomb | _resolve_timed, len, dnswire.parse, pytest.mark.parametrize, _chain_of_questions, _wide_name_questions, _hdr |
| 117 | `test_a_query_carrying_more_than_8_other_records_gets_a_header_only_formerr` | booted, extra, formerr | _hdr, dnswire.encode_name, _null_rr, _resolve_timed, len, dnswire.parse, pytest.mark.parametrize |
| 130 | `test_a_truncated_packet_with_qr_set_is_dropped_not_answered_with_formerr` | booted | struct.pack, _resolve_timed |
| 138 | `_Collector` | class | asyncio.DatagramProtocol |
| 139 | `_Collector.__init__` | — | field access / literal construction |
| 142 | `_Collector.datagram_received` | data, addr | self.replies.append |
| 146 | `test_udp_queries_beyond_the_in_flight_limit_are_dropped_with_one_log_line` | booted, monkeypatch | monkeypatch.setattr, asyncio.run, scenario, dnswire.parse, len, str |
| 152 | `test_udp_queries_beyond_the_in_flight_limit_are_dropped_with_one_log_line.scenario` | — | FakeProxyUpstream, FakeUnbound, pfb_dns_proxy.Frontend, serve_plain, _Collector, asyncio.get_running_loop().create_datagram_endpoint, asyncio.get_running_loop, range, transport.sendto, build_query, len, asyncio.sleep |
| 179 | `test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail` | booted, monkeypatch | monkeypatch.setattr, dnswire.parse, asyncio.run, scenario, len |
| 188 | `test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail.out_of_descriptors` | factory | kwargs.get, OSError, real |
| 193 | `test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail.scenario` | — | pfb_dns_proxy.Frontend, serve_plain, monkeypatch.setattr, udp_exchange, build_query, frontend.stop |
| 209 | `test_a_tcp_client_that_stops_reading_loses_its_connection` | booted, monkeypatch | monkeypatch.setattr, asyncio.run, scenario |
| 213 | `test_a_tcp_client_that_stops_reading_loses_its_connection.drain_that_never_finishes_on_the_server_side` | — | self.get_extra_info, asyncio.sleep, real_drain |
| 220 | `test_a_tcp_client_that_stops_reading_loses_its_connection.scenario` | — | pfb_dns_proxy.Frontend, serve_plain, monkeypatch.setattr, asyncio.open_connection, build_query, writer.write, struct.pack, len, asyncio.wait_for, reader.readexactly, reader.read, writer.close |
| 243 | `test_a_hung_test_is_failed_by_the_alarm_instead_of_stalling_the_run` | tmp_path | (tmp_path / 'test_spin.py').write_text, str, Path, subprocess.run |
| 262 | `_AnswersOnceThenCloses` | class | FakeProxyUpstream |
| 265 | `_AnswersOnceThenCloses._tcp_client` | reader, writer | reader.readexactly, self.headers.append, struct.unpack, self.unbound.answer, writer.write, struct.pack, len, writer.drain, writer.close |
| 279 | `test_an_upstream_tcp_connection_unbound_closed_while_idle_is_reopened_once` | booted | asyncio.run, scenario, dnswire.parse, len |
| 280 | `test_an_upstream_tcp_connection_unbound_closed_while_idle_is_reopened_once.scenario` | — | _AnswersOnceThenCloses, FakeUnbound, pfb_dns_proxy.Frontend, serve_plain, asyncio.open_connection, build_query, writer.write, struct.pack, len, struct.unpack, asyncio.wait_for, reader.readexactly |
| 306 | `test_the_question_class_reaches_the_module` | booted, monkeypatch | monkeypatch.setattr, dnswire.encode, dnswire.Message, dnswire.Question, _resolve_timed |
| 310 | `test_the_question_class_reaches_the_module.spy` | id, event, qstate, qdata | seen.append, real |
| 320 | `test_a_name_first_written_beyond_the_14_bit_pointer_range_is_never_a_pointer_target` | — | dnswire.RR, bytes, dnswire.encode, dnswire.Message, len, dnswire.parse |
| 333 | `_ScriptedUnbound` | class | asyncio.DatagramProtocol |
| 336 | `_ScriptedUnbound.__init__` | script | field access / literal construction |
| 340 | `_ScriptedUnbound.connection_made` | transport | field access / literal construction |
| 343 | `_ScriptedUnbound.datagram_received` | data, addr | self.script, dnswire.parse, split_proxy_header, self.transport.sendto |
| 349 | `_reply_for` | query, qid, address | dnswire.encode, dnswire.Message, dnswire.rr_from_text |
| 356 | `_asked_over_udp` | booted, script | dnswire.parse, asyncio.run, scenario |
| 359 | `_asked_over_udp.scenario` | — | asyncio.get_running_loop().create_datagram_endpoint, asyncio.get_running_loop, _ScriptedUnbound, pfb_dns_proxy.Frontend, upstream.get_extra_info, serve_plain, udp_exchange, build_query, frontend.stop, upstream.close |
| 374 | `test_upstream_replies_with_another_id_or_under_2_bytes_are_ignored_until_the_right_one_arrives` | booted | _asked_over_udp, bytes |
| 377 | `test_upstream_replies_with_another_id_or_under_2_bytes_are_ignored_until_the_right_one_arrives.script` | query | _reply_for |
| 387 | `test_only_upstream_replies_that_are_not_for_this_query_give_servfail_after_the_timeout` | booted, kind | _asked_over_udp, pytest.mark.parametrize |
| 390 | `test_only_upstream_replies_that_are_not_for_this_query_give_servfail_after_the_timeout.script` | query | _reply_for |

### test_integration_unbound.py

| Line | Symbol | Inputs | Operations or checks |
|---:|---|---|---|
| 71 | `_conf` | port, authoritative_port, observer | field access / literal construction |
| 101 | `LogTail` | class | local data or helper |
| 104 | `LogTail.__init__` | container | threading.Condition, subprocess.Popen, threading.Thread, self._thread.start |
| 116 | `LogTail._pump` | — | self.lines.append, line.rstrip, self._cond.notify_all |
| 123 | `LogTail.mark` | — | len |
| 127 | `LogTail.wait_for` | needle, since | self._cond.wait_for, any, AssertionError |
| 134 | `LogTail.close` | — | self._proc.kill, self._proc.wait, self._thread.join |
| 140 | `_docker` | stdin, timeout | subprocess.run, pytest.fail |
| 149 | `_free_port` | — | socket.socket, probe.bind, probe.getsockname |
| 155 | `RunningUnbound` | class | local data or helper |
| 156 | `RunningUnbound.__init__` | port, tail, authoritative, conf_dir, observed | field access / literal construction |
| 168 | `RunningUnbound.socket_path` | — | field access / literal construction |
| 173 | `_run_unbound` | tmp_path_factory, observer | _docker, pytest.fail, probe.stderr.strip, FakeAuthoritative, FakeUnbound, _free_port, tmp_path_factory.mktemp, (conf_dir / 'unbound.conf').write_text, _conf, shutil.copy, uuid.uuid4, authoritative.close |
| 207 | `unbound` | tmp_path_factory | _run_unbound, pytest.fixture |
| 213 | `observed_unbound` | tmp_path_factory | _run_unbound, pytest.fixture |
| 222 | `slow_authoritative` | unbound | field access / literal construction |
| 230 | `_through_frontend` | booted, unbound, scenario | asyncio.run, main |
| 233 | `_through_frontend.main` | — | pfb_dns_proxy.Frontend, serve_plain, frontend.serve_observer, str, scenario, frontend.stop |
| 246 | `_answers` | wire | dnswire.parse |
| 250 | `_dnsbl_rows` | booted | next, csv.reader, name.endswith |
| 254 | `test_blocked_name_is_answered_by_the_proxy_and_unbound_never_logs_it` | booted, unbound | unbound.tail.mark, _through_frontend, _answers, bytes, unbound.tail.wait_for, _dnsbl_rows |
| 259 | `test_blocked_name_is_answered_by_the_proxy_and_unbound_never_logs_it.scenario` | server | udp_exchange, build_query |
| 272 | `test_allowed_name_carries_unbounds_answer_and_unbounds_log_shows_the_real_client` | booted, unbound | unbound.tail.mark, _through_frontend, dnswire.parse, _answers, bytes, unbound.tail.wait_for, any |
| 277 | `test_allowed_name_carries_unbounds_answer_and_unbounds_log_shows_the_real_client.scenario` | server | udp_exchange, build_query, tcp_exchange |
| 291 | `test_client_in_a_refused_subnet_gets_refused_through_the_proxy` | booted, unbound | _through_frontend, dnswire.parse |
| 292 | `test_client_in_a_refused_subnet_gets_refused_through_the_proxy.scenario` | server | udp_exchange, build_query, tcp_exchange |
| 302 | `test_cname_chain_reaching_a_blocked_name_gets_the_block_answer` | booted, unbound | unbound.tail.mark, _through_frontend, _answers, unbound.tail.wait_for, _dnsbl_rows |
| 305 | `test_cname_chain_reaching_a_blocked_name_gets_the_block_answer.scenario` | server | udp_exchange, build_query |
| 315 | `test_safesearch_cname_redirect_gives_the_client_the_cname_and_the_chased_address` | ss_booted, unbound | unbound.tail.mark, _through_frontend, _answers, dnswire.encode_name, bytes, unbound.tail.wait_for, any |
| 320 | `test_safesearch_cname_redirect_gives_the_client_the_cname_and_the_chased_address.scenario` | server | udp_exchange, build_query |
| 340 | `test_safesearch_target_without_an_address_gets_the_modules_baked_address` | ss_booted, unbound, name, target, baked | unbound.tail.mark, _through_frontend, _answers, bytes, int, baked.split, unbound.tail.wait_for, pytest.mark.parametrize |
| 345 | `test_safesearch_target_without_an_address_gets_the_modules_baked_address.scenario` | server | tcp_exchange, build_query |
| 353 | `test_dot_client_gets_dnsbl_and_unbound_answers_and_unbounds_log_shows_the_tls_client` | booted, unbound, tmp_path | make_certificate, trust.write_bytes, config.write_text, config_xml, _free_port, cert_element, b64, pfsense_dot.read_settings, unbound.tail.mark, asyncio.run, main, _answers |
| 364 | `test_dot_client_gets_dnsbl_and_unbound_answers_and_unbounds_log_shows_the_tls_client.main` | — | pfb_dns_proxy.Frontend, serve_dot, pfsense_dot.server_context, dot_exchange, build_query, frontend.stop |
| 389 | `test_without_a_module_a_listed_name_is_answered_by_unbound_and_its_log_shows_the_real_client` | unbound | unbound.tail.mark, asyncio.run, main, _answers, bytes, unbound.tail.wait_for, any |
| 394 | `test_without_a_module_a_listed_name_is_answered_by_unbound_and_its_log_shows_the_real_client.main` | — | pfb_dns_proxy.Frontend, serve_plain, udp_exchange, build_query, tcp_exchange, frontend.stop |
| 412 | `test_without_a_module_dot_forwards_a_listed_name_and_unbounds_log_shows_the_tls_client` | unbound, tmp_path | make_certificate, trust.write_bytes, config.write_text, config_xml, _free_port, cert_element, b64, pfsense_dot.read_settings, unbound.tail.mark, _answers, asyncio.run, main |
| 423 | `test_without_a_module_dot_forwards_a_listed_name_and_unbounds_log_shows_the_tls_client.main` | — | pfb_dns_proxy.Frontend, serve_dot, pfsense_dot.server_context, dot_exchange, build_query, frontend.stop |
| 436 | `test_the_real_process_starts_with_no_pfb_unbound_py_and_forwards_to_a_real_unbound` | unbound, tmp_path | unbound.tail.mark, str, running_proxy, asyncio.run, udp_exchange, build_query, _answers, bytes, unbound.tail.wait_for |
| 453 | `test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer` | gp_booted, unbound, slow_authoritative, transport, filtered_first | uuid.uuid4, range, unbound.tail.mark, _through_frontend, zip, dict, _answers, dnswire.encode_name, bytes, unbound.tail.wait_for, _dnsbl_rows, n.rstrip |
| 466 | `test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer.scenario` | server | exchange, build_query |
| 498 | `Signature` | class | local data or helper |
| 551 | `_fresh` | prefix | uuid.uuid4 |
| 556 | `_upstream_blocks` | booted, name | _dnsbl_rows, name.rstrip |
| 562 | `_logged_through` | booted, name | asyncio.to_thread, bool, _upstream_blocks |
| 570 | `test_each_upstream_signature_is_logged_as_the_module_logs_it_inside_unbound` | fwd_booted, observed_unbound, signature, edns | _fresh, _through_frontend, _upstream_blocks, set, len, pytest.mark.parametrize, SIGNATURES.values, SIGNATURES.keys |
| 577 | `test_each_upstream_signature_is_logged_as_the_module_logs_it_inside_unbound.scenario` | server | udp_exchange, build_query, _logged_through |
| 593 | `test_an_upstream_block_is_logged_for_the_client_that_asked_over_udp_and_over_tcp` | fwd_booted, observed_unbound | _fresh, UpstreamVerdict, _through_frontend, _upstream_blocks |
| 601 | `test_an_upstream_block_is_logged_for_the_client_that_asked_over_udp_and_over_tcp.scenario` | server | udp_exchange, build_query, tcp_exchange, _logged_through |
| 613 | `test_an_upstream_block_is_logged_once_when_unbound_fetched_it_not_for_each_client_it_answers` | fwd_booted, observed_unbound | _fresh, UpstreamVerdict, _through_frontend, asked_upstream, _upstream_blocks |
| 622 | `test_an_upstream_block_is_logged_once_when_unbound_fetched_it_not_for_each_client_it_answers.asked_upstream` | — | [dnswire.parse(wire).questions[0].name.lower() for wire in upstream.queries].count, dnswire.parse(wire).questions[0].name.lower, dnswire.parse |
| 625 | `test_an_upstream_block_is_logged_once_when_unbound_fetched_it_not_for_each_client_it_answers.scenario` | server | udp_exchange, build_query, asked_upstream, _logged_through |
| 638 | `_ede_codes` | message | len, struct.unpack, codes.append |
| 655 | `test_unbound_hides_the_upstream_signals_from_the_proxy_which_is_why_the_observer_exists` | fwd_booted, unbound, verdict | _fresh, dnswire.parse, _through_frontend, bool, _ede_codes, pytest.mark.parametrize, UpstreamVerdict |
| 664 | `test_unbound_hides_the_upstream_signals_from_the_proxy_which_is_why_the_observer_exists.scenario` | server | udp_exchange, build_query |

### test_listen_errors.py

| Line | Symbol | Inputs | Operations or checks |
|---:|---|---|---|
| 38 | `busy_port` | — | socket.create_server, occupant.getsockname |
| 45 | `no_boot` | monkeypatch | monkeypatch.setattr, pytest.fail |
| 51 | `quiet_boot` | module_dir, monkeypatch | monkeypatch.chdir, monkeypatch.setattr |
| 55 | `quiet_boot.boot_without_log_files` | directory | real_boot, monkeypatch.setattr |
| 65 | `_serve` | argv | pfb_dns_proxy.parse_args, asyncio.run, scenario |
| 69 | `_serve.scenario` | — | asyncio.Event, asyncio.get_running_loop().create_future, asyncio.get_running_loop, asyncio.create_task, pfb_dns_proxy.serve, asyncio.wait, task.done, task.result, ready.done, pytest.fail, ready.result, udp_exchange |
| 89 | `_skip_lines` | stderr | stderr.splitlines |
| 93 | `_dot_config` | directory, certificate, tls_port | config.write_text, config_xml, cert_element, b64 |
| 107 | `test_an_address_that_cannot_bind_is_skipped_with_one_line_and_the_others_are_served` | host, reason, busy_port, module_dir, quiet_boot, capfd | str, _serve, capfd.readouterr, _skip_lines, SKIPPED.format, pytest.mark.parametrize |
| 126 | `test_an_address_that_cannot_bind_is_skipped_wherever_it_is_in_the_list` | busy_port, module_dir, quiet_boot, capfd | str, _serve, _skip_lines, capfd.readouterr, SKIPPED.format |
| 137 | `test_a_dot_address_that_cannot_bind_is_skipped_and_the_other_dot_addresses_are_served` | tmp_path, module_dir, certificate, quiet_boot, capfd | socket.create_server, occupant.getsockname, _dot_config, str, _serve, len, _skip_lines, capfd.readouterr, SKIPPED.format |
| 156 | `test_dot_that_binds_nowhere_does_not_stop_the_plain_listeners` | tmp_path, module_dir, certificate, quiet_boot, capfd | socket.create_server, occupant.getsockname, _dot_config, str, _serve, len, _skip_lines, capfd.readouterr, SKIPPED.format |
| 180 | `test_a_dot_setup_that_cannot_be_served_is_one_error_line_and_plain_dns_keeps_serving` | tmp_path, module_dir, quiet_boot, capfd, config_kwargs, reason | config.write_text, config_xml, str, _serve, len, capfd.readouterr, err.splitlines, line.startswith, pytest.mark.parametrize |
| 201 | `test_when_no_address_binds_each_is_logged_once_and_it_exits_1_without_booting` | busy_port, no_boot, capfd | str, pfb_dns_proxy.main, capfd.readouterr().err.splitlines, capfd.readouterr, SKIPPED.format |
| 215 | `test_the_real_process_exits_1_with_one_line_per_address_when_none_can_be_bound` | busy_port, tmp_path | subprocess.run, str, SKIPPED.format, run.stderr.splitlines |

### test_no_module.py

| Line | Symbol | Inputs | Operations or checks |
|---:|---|---|---|
| 53 | `_resolve` | module, wire, forward | pfb_dns_proxy.Frontend, asyncio.run, frontend.resolve |
| 58 | `_framed` | wire | struct.pack, len |
| 62 | `_Collector` | class | asyncio.DatagramProtocol |
| 63 | `_Collector.__init__` | — | field access / literal construction |
| 66 | `_Collector.datagram_received` | data, addr | self.replies.append |
| 74 | `test_a_query_the_module_would_answer_itself_goes_to_unbound_untouched_without_a_module` | booted, wire | FakeUnbound, _resolve, list, pytest.mark.parametrize |
| 84 | `test_a_query_the_module_would_answer_itself_goes_to_unbound_untouched_without_a_module.forward` | sent | seen.append |
| 93 | `test_unbound_not_answering_is_a_servfail_for_the_query_with_one_warning_naming_it` | capfd | build_query, dnswire.parse, _resolve, capfd.readouterr |
| 96 | `test_unbound_not_answering_is_a_servfail_for_the_query_with_one_warning_naming_it.silent` | _wire | field access / literal construction |
| 105 | `test_a_query_without_a_question_gets_formerr_and_never_reaches_unbound` | — | FakeUnbound, struct.pack, dnswire.parse, _resolve |
| 113 | `test_a_response_packet_is_dropped_and_never_reaches_unbound` | — | FakeUnbound, FakeUnbound(ZONE).answer, build_query, _resolve |
| 123 | `test_udp_and_tcp_forward_a_listed_name_with_the_real_client_in_the_proxyv2_header` | — | build_query, asyncio.run, scenario, FakeUnbound(ZONE).answer, FakeUnbound, dnswire.parse, proxyv2.header |
| 126 | `test_udp_and_tcp_forward_a_listed_name_with_the_real_client_in_the_proxyv2_header.scenario` | — | FakeProxyUpstream, FakeUnbound, pfb_dns_proxy.Frontend, serve_plain, SimpleNamespace, udp_exchange, tcp_exchange, list, frontend.stop |
| 150 | `test_dot_forwards_a_listed_name_with_the_tls_client_in_the_proxyv2_header` | tmp_path, certificate | trust.write_bytes, pfsense_dot.server_context, pfsense_dot.DotSettings, build_query, asyncio.run, scenario, FakeUnbound(ZONE).answer, FakeUnbound, proxyv2.header |
| 159 | `test_dot_forwards_a_listed_name_with_the_tls_client_in_the_proxyv2_header.scenario` | — | FakeProxyUpstream, FakeUnbound, pfb_dns_proxy.Frontend, serve_dot, dot_exchange, list, frontend.stop |
| 175 | `test_tcp_clients_over_the_cap_are_closed_unread_without_a_module` | — | asyncio.run, scenario |
| 176 | `test_tcp_clients_over_the_cap_are_closed_unread_without_a_module.scenario` | — | FakeProxyUpstream, FakeUnbound, pfb_dns_proxy.Frontend, serve_plain, asyncio.open_connection, writer.write, _framed, build_query, asyncio.wait_for, reader.readexactly, extra_reader.read, len |
| 200 | `test_udp_queries_over_the_in_flight_cap_are_dropped_without_a_module` | monkeypatch | asyncio.run, scenario |
| 201 | `test_udp_queries_over_the_in_flight_cap_are_dropped_without_a_module.scenario` | — | asyncio.Event, monkeypatch.setattr, dropped.set, FakeProxyUpstream, FakeUnbound, pfb_dns_proxy.Frontend, serve_plain, _Collector, asyncio.get_running_loop().create_datagram_endpoint, asyncio.get_running_loop, transport.sendto, build_query |
| 226 | `test_no_module_is_off_unless_asked_for` | — | pfb_dns_proxy.parse_args |
| 232 | `boots` | module_dir, monkeypatch | monkeypatch.chdir, monkeypatch.setattr |
| 237 | `boots.boot_without_log_files` | directory | booted_from.append, real_boot, monkeypatch.setattr |
| 249 | `_serve_and_ask` | argv, wire | asyncio.run, scenario |
| 253 | `_serve_and_ask.scenario` | — | FakeProxyUpstream, FakeUnbound, pfb_dns_proxy.parse_args, asyncio.Event, asyncio.get_running_loop().create_future, asyncio.get_running_loop, asyncio.create_task, pfb_dns_proxy.serve, asyncio.wait, task.done, task.result, ready.done |
| 283 | `test_the_module_boots_and_the_observer_socket_exists_only_with_a_module` | extra, booted_from_module_dir, observer, forwarded, answer, module_dir, boots | _serve_and_ask, str, build_query, dnswire.parse, pytest.mark.parametrize, pytest.param |
| 298 | `test_serve_starts_and_forwards_with_no_pfb_unbound_py_in_the_module_dir` | where, tmp_path, monkeypatch | monkeypatch.chdir, module_dir.mkdir, _serve_and_ask, str, build_query, dnswire.parse, pytest.mark.parametrize |
| 310 | `test_the_real_process_starts_with_no_module_dir_forwards_and_stops_cleanly_on_sigterm` | tmp_path | free_port, str, running_proxy, dnswire.parse, asyncio.run, udp_exchange, build_query, (tmp_path / pfb_dns_proxy.OBSERVER_SOCKET).exists |

### test_privilege_drop.py

| Line | Symbol | Inputs | Operations or checks |
|---:|---|---|---|
| 39 | `test_user_defaults_to_no_drop` | — | pfb_dns_proxy.parse_args |
| 48 | `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one` | no_module, module_dir, tmp_path, certificate, monkeypatch | pwd.getpwnam, cert_element, b64, config.write_text, config_xml, free_port, monkeypatch.chdir, monkeypatch.setattr, spy, record, asyncio.run, scenario |
| 62 | `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.spy` | name, real | field access / literal construction |
| 63 | `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.spy.wrapper` | — | events.append, real |
| 69 | `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.record` | name | events.append |
| 74 | `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.boot_without_log_files` | directory | events.append, real_boot, monkeypatch.setattr |
| 89 | `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.scenario` | — | FakeProxyUpstream, FakeUnbound, pfb_dns_proxy.parse_args, str, asyncio.Event, asyncio.get_running_loop().create_future, asyncio.get_running_loop, asyncio.create_task, pfb_dns_proxy.serve, asyncio.wait_for, stop.set |
| 121 | `test_an_unknown_or_empty_user_exits_1_before_anything_is_bound` | name, monkeypatch, capsys | monkeypatch.setattr, pytest.fail, pfb_dns_proxy.main, capsys.readouterr, pytest.mark.parametrize |
| 131 | `test_an_unknown_or_empty_user_makes_the_real_process_exit_1` | tmp_path, name | subprocess.run, str, pytest.mark.parametrize |
| 144 | `test_a_drop_the_os_refuses_exits_1_with_a_message_before_the_module_boots` | failing, monkeypatch, capsys | monkeypatch.setattr, pytest.fail, pfb_dns_proxy.main, capsys.readouterr, pytest.mark.parametrize |
| 147 | `test_a_drop_the_os_refuses_exits_1_with_a_message_before_the_module_boots.refuse` | — | PermissionError |
| 161 | `_interpreter_for` | user | dict.fromkeys, shutil.which, filter, subprocess.run, pytest.fail, list |
| 180 | `_module_dir_for_any_user` | — | Path, tempfile.mkdtemp, directory.chmod, shutil.copyfile, (directory / name).chmod, (directory / 'pfb_py_raw').mkdir, (directory / 'pfb_py_raw' / 'feed.txt').write_text, json.dumps, (directory / 'pfb_py_sources.json').write_text, (directory / 'pfb_unbound.ini').write_text |
| 196 | `_status_ids` | pid | Path(f'/proc/{pid}/status').read_text(encoding='utf-8').splitlines, Path(f'/proc/{pid}/status').read_text, Path, line.partition, int, value.split |
| 208 | `test_the_real_process_serves_as_the_named_user_and_its_files_belong_to_that_user` | user | pwd.getpwnam, _interpreter_for, _module_dir_for_any_user, str, free_port, subprocess.Popen, threading.Timer, watchdog.start, seen.append, re.search, int, match.group |
| 256 | `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir` | user, tmp_path | pwd.getpwnam, free_port, str, running_proxy, _interpreter_for, dnswire.parse, asyncio.run, udp_exchange, build_query, _status_ids, pytest.mark.parametrize |

### test_proxyv2.py

| Line | Symbol | Inputs | Operations or checks |
|---:|---|---|---|
| 17 | `test_signature_constant` | — | field access / literal construction |
| 21 | `test_ipv4_udp` | — | proxyv2.header |
| 25 | `test_ipv4_tcp` | — | proxyv2.header |
| 29 | `test_ipv6_udp` | — | proxyv2.header |
| 33 | `test_ipv6_tcp` | — | proxyv2.header |
| 37 | `test_length_field_counts_everything_after_the_fixed_16_bytes` | — | int.from_bytes, len, proxyv2.header |
| 43 | `test_mixed_address_families_are_rejected` | — | pytest.raises, proxyv2.header |
| 48 | `test_non_address_host_is_rejected` | — | pytest.raises, proxyv2.header |

### test_safesearch.py

| Line | Symbol | Inputs | Operations or checks |
|---:|---|---|---|
| 64 | `TargetTroubles` | class | FakeUnbound |
| 67 | `TargetTroubles.answer` | wire | super().answer, super, dnswire.parse, dnswire.encode, dnswire.Message |
| 74 | `TargetTroubles.__call__` | wire | dnswire.parse, self.queries.append, self.answer |
| 82 | `cache_calls` | ss_booted | field access / literal construction |
| 88 | `cache_calls.store` | qstate, qinfo, msgrep, is_referral | calls.append |
| 92 | `cache_calls.invalidate` | qstate, qinfo | calls.append |
| 100 | `_resolve` | booted, wire, forward, client | pfb_dns_proxy.Frontend, dnswire.parse, asyncio.run, frontend.resolve |
| 105 | `_answers` | reply | field access / literal construction |
| 109 | `_asked` | unbound | dnswire.parse |
| 119 | `test_cname_is_chased_and_the_client_gets_the_cname_plus_the_targets_address` | ss_booted, cache_calls, qtype, address | FakeUnbound, _resolve, build_query, _answers, _asked, pytest.mark.parametrize |
| 136 | `test_the_www_variant_of_a_safesearch_name_is_redirected_too` | ss_booted | _resolve, build_query, FakeUnbound, _answers, dnswire.encode_name |
| 144 | `test_the_first_upstream_query_is_the_clients_own_bytes_and_the_chase_is_a_fresh_recursive_one` | ss_booted | FakeUnbound, build_query, _resolve, dnswire.parse |
| 157 | `test_the_chase_has_no_edns_when_the_client_has_none` | ss_booted | FakeUnbound, _resolve, build_query, dnswire.parse |
| 163 | `_dnssec_ok_bits` | wire | bool, dnswire.parse |
| 173 | `test_the_chase_carries_the_clients_dnssec_ok_bit_or_no_opt_at_all` | ss_booted, client_edns, client_do, chase | FakeUnbound, _resolve, build_query, _dnssec_ok_bits, pytest.mark.parametrize |
| 182 | `test_other_query_types_for_a_safesearch_name_are_relayed_untouched` | ss_booted | FakeUnbound, build_query, _resolve, dnswire.parse, FakeUnbound(ZONE).answer, _asked |
| 190 | `test_a_target_the_dnsbl_blocks_gets_the_block_answer_for_the_safesearch_name` | ss_booted | _resolve, build_query, FakeUnbound, _answers |
| 200 | `test_a_chase_without_an_address_gets_the_baked_address` | ss_booted, name | TargetTroubles, _resolve, build_query, _answers, ipaddress.IPv4Address, len, _asked, pytest.mark.parametrize |
| 213 | `test_aaaa_without_an_address_gets_the_baked_v6` | ss_booted | _resolve, build_query, FakeUnbound, _answers, ipaddress.IPv6Address |
| 218 | `test_no_chased_address_and_no_baked_address_leaves_the_client_the_lone_cname` | ss_booted | _resolve, build_query, FakeUnbound, _answers, dnswire.encode_name |
| 230 | `test_a_module_that_keeps_asking_for_restarts_gets_one_chase_then_servfail` | ss_booted, monkeypatch | monkeypatch.setattr, FakeUnbound, _resolve, build_query, _asked |
| 233 | `test_a_module_that_keeps_asking_for_restarts_gets_one_chase_then_servfail.restart_forever` | id, event, qstate, qdata | shim.DNSMessage, planted.answer.append, planted.set_return_msg |
| 250 | `test_a_restart_with_nothing_planted_is_servfail_without_a_chase` | ss_booted, monkeypatch, name | monkeypatch.setattr, FakeUnbound, _resolve, build_query, _asked, pytest.mark.parametrize |
| 253 | `test_a_restart_with_nothing_planted_is_servfail_without_a_chase.restart` | id, event, qstate, qdata | field access / literal construction |
| 266 | `test_the_chase_reaches_unbound_behind_the_same_proxyv2_header_as_the_clients_query` | ss_booted | asyncio.run, scenario, _answers, dnswire.parse, proxyv2.header, struct.unpack |
| 267 | `test_the_chase_reaches_unbound_behind_the_same_proxyv2_header_as_the_clients_query.scenario` | — | FakeUnbound, FakeProxyUpstream, pfb_dns_proxy.Frontend, serve_plain, udp_exchange, build_query, list, upstream.headers.clear, tcp_exchange, _asked, frontend.stop |

### test_unbound_clause_shape.py

| Line | Symbol | Inputs | Operations or checks |
|---:|---|---|---|
| 51 | `_our_clause` | — | MOVE_TEST.read_text, re.search, re.findall, declaration.group, ''.join, ast.literal_eval |
| 61 | `_sockets` | container | set, _docker, text.splitlines, line.split, fields[1].partition, found.add, int |
| 80 | `_unbound` | conf_dir | _docker, pytest.fail, probe.stderr.strip, uuid.uuid4, LogTail, tail.wait_for, tail.close |
| 108 | `_conf_dir` | tmp_path, text | (tmp_path / 'unbound.conf').write_text |
| 113 | `test_clause_text_is_the_one_the_php_move_pins` | — | _our_clause, clause.startswith, clause.endswith |
| 119 | `test_without_our_clause_unbound_holds_loopback_53` | tmp_path | _unbound, _conf_dir, _sockets |
| 128 | `test_with_our_clause_unbound_holds_only_loopback_5353_and_5354` | tmp_path | _unbound, _conf_dir, _our_clause, _sockets, sorted |

### test_unbound_shim.py

| Line | Symbol | Inputs | Operations or checks |
|---:|---|---|---|
| 24 | `_names_pfb_unbound_expects_injected` | — | ast.parse, PFB_UNBOUND.read_text, isinstance, AssertionError |
| 34 | `_load_stub` | — | importlib.util.spec_from_file_location, importlib.util.module_from_spec, spec.loader.exec_module |
| 43 | `_clean_registry` | — | shim.callbacks.clear, pytest.fixture |
| 49 | `_qstate` | name, qtype, ip | shim.module_qstate, shim.query_info |
| 56 | `test_every_name_pfb_unbound_expects_is_provided` | — | _names_pfb_unbound_expects_injected, hasattr |
| 62 | `test_constants_carry_the_values_of_the_repo_stub` | — | _load_stub, getattr, _names_pfb_unbound_expects_injected, isinstance |
| 72 | `test_log_functions_write_to_the_real_stderr` | monkeypatch | io.StringIO, monkeypatch.setattr, shim.log_info, shim.log_warn, shim.log_err, captured.getvalue().splitlines, captured.getvalue |
| 84 | `test_register_inplace_callbacks_store_the_callable_per_kind` | — | shim.module_env, shim.register_inplace_cb_reply, shim.register_inplace_cb_reply_cache, shim.register_inplace_cb_reply_local, shim.register_inplace_cb_reply_servfail, shim.register_inplace_cb_query_response |
| 85 | `test_register_inplace_callbacks_store_the_callable_per_kind.callback` | — | field access / literal construction |
| 106 | `_retained` | — | len, vars(shim).items, vars, isinstance |
| 111 | `test_the_cache_calls_are_no_ops_that_remember_nothing` | — | _qstate, _retained, shim.storeQueryInCache, shim.invalidateQueryInCache, range |
| 123 | `test_reply_callback_gets_the_client_address_in_repinfo` | — | shim.register_inplace_cb_reply, shim.module_env, _qstate, shim.fire_reply_callback |
| 126 | `test_reply_callback_gets_the_client_address_in_repinfo.callback` | qinfo, qstate, rep, rcode, edns, opts, region | seen.update |
| 139 | `test_a_raising_reply_callback_is_logged_not_propagated` | monkeypatch | io.StringIO, monkeypatch.setattr, shim.register_inplace_cb_reply, shim.module_env, shim.fire_reply_callback, _qstate, captured.getvalue |
| 143 | `test_a_raising_reply_callback_is_logged_not_propagated.boom` | — | RuntimeError |
| 151 | `test_firing_a_kind_nobody_registered_is_a_no_op` | — | shim.fire_reply_callback, _qstate |
| 155 | `test_query_response_callback_gets_the_qstate_and_the_response_as_pythonmod_passes_them` | — | shim.register_inplace_cb_query_response, shim.module_env, _qstate, shim.fire_query_response |
| 158 | `test_query_response_callback_gets_the_qstate_and_the_response_as_pythonmod_passes_them.callback` | qstate, response | seen.update |
| 168 | `test_a_raising_query_response_callback_is_logged_not_propagated` | monkeypatch | io.StringIO, monkeypatch.setattr, shim.register_inplace_cb_query_response, shim.module_env, shim.fire_query_response, _qstate, captured.getvalue |
| 172 | `test_a_raising_query_response_callback_is_logged_not_propagated.boom` | — | RuntimeError |
| 180 | `test_firing_query_response_with_nobody_registered_is_a_no_op` | — | shim.fire_query_response, _qstate |
| 184 | `test_an_edns_option_reads_as_pythonmod_shows_it_to_the_module` | — | _qstate, shim.EdnsOpt, bytes |
| 194 | `test_query_info_exposes_what_the_module_reads` | — | shim.query_info |
| 203 | `test_qstate_exposes_client_address_through_the_mesh_reply_list` | — | _qstate |
| 210 | `test_qstate_starts_unfinished_and_ext_state_is_indexable_per_module` | — | _qstate, list |
| 222 | `test_dnsmessage_builds_rrsets_in_unbounds_rr_data_layout` | — | _qstate, shim.DNSMessage, msg.answer.append, msg.set_return_msg |
| 238 | `test_rrsets_past_the_end_read_as_none_like_the_swig_wrapper` | — | _qstate, shim.DNSMessage, msg.authority.append, msg.set_return_msg |
| 249 | `test_dnsmessage_with_an_unencodable_rr_fails_without_touching_return_msg` | — | _qstate, shim.DNSMessage, msg.answer.append, msg.set_return_msg |
| 257 | `test_dnsmessage_aa_flag_marks_the_reply_authoritative` | — | _qstate, shim.DNSMessage, msg.answer.append, msg.set_return_msg |
| 265 | `test_upstream_reply_becomes_return_msg_with_uncompressed_cname_rdata` | — | dnswire.Message, dnswire.Question, dnswire.rr_from_text, dnswire.make_opt, shim.DnsMsg.from_message, dnswire.parse, dnswire.encode |
| 288 | `test_upstream_edns_is_removed_from_the_message_like_createresponse_does` | — | dnswire.Message, dnswire.Question, dnswire.make_opt, shim.DnsMsg.from_message |
| 294 | `test_rrsig_is_attached_to_the_rrset_it_covers` | — | dnswire.RR, struct.pack, bytes, dnswire.rr_from_text, dnswire.Message, dnswire.Question, shim.DnsMsg.from_message, dnswire.parse, dnswire.encode, len |
| 306 | `test_replacement_message_keeps_the_sections_the_proxy_will_encode` | — | _qstate, shim.DNSMessage, msg.answer.append, msg.set_return_msg, bytes |
| 318 | `test_install_injects_names_before_import_and_uninstall_restores` | tmp_path, monkeypatch | (tmp_path / 'pfb_unbound.py').write_text, monkeypatch.chdir, object, monkeypatch.setattr, monkeypatch.delattr, list, shim.install, str, getattr, shim.uninstall, hasattr, sys.modules.get |
| 346 | `test_install_failure_leaves_nothing_behind` | tmp_path, monkeypatch | (tmp_path / 'pfb_unbound.py').write_text, monkeypatch.chdir, monkeypatch.delattr, monkeypatch.setattr, list, pytest.raises, shim.install, str, hasattr |

### test_upstream_observer.py

| Line | Symbol | Inputs | Operations or checks |
|---:|---|---|---|
| 42 | `Observer` | class | local data or helper |
| 48 | `observer` | — | importlib.util.spec_from_file_location, importlib.util.module_from_spec, setattr, getattr, spec.loader.exec_module, Observer, sock.close |
| 60 | `observer.register` | callback, env, id | field access / literal construction |
| 72 | `_upstream_response` | name, qtype, client, flags, options | shim.module_qstate, shim.query_info, shim.EdnsOpt, shim.DnsMsg |
| 86 | `_listen` | path | socket.socket, receiver.bind, str, receiver.settimeout |
| 96 | `test_the_observer_registers_the_upstream_response_callback_and_nothing_else` | observer | observer.module.init_standard, shim.module_env, list |
| 102 | `test_the_observer_sends_the_raw_upstream_facts_in_one_datagram` | observer, tmp_path, monkeypatch | monkeypatch.chdir, observer.module.init_standard, shim.module_env, _listen, _upstream_response, json.loads, receiver.recv, EDE15_BLOCKED[1].hex |
| 123 | `test_resolution_goes_on_when_the_proxy_is_not_listening` | observer, tmp_path, monkeypatch, listener | monkeypatch.chdir, socket.socket, gone.bind, observer.module.init_standard, shim.module_env, _upstream_response, pytest.mark.parametrize |
| 134 | `test_a_response_the_observer_cannot_describe_resolves_on_and_says_so` | observer, monkeypatch | monkeypatch.setattr, observer.module.init_standard, shim.module_env, _upstream_response, len |
| 157 | `test_the_observer_is_a_pass_through_in_unbounds_module_chain` | observer, event, state | _upstream_response, observer.module.operate, pytest.mark.parametrize |
| 165 | `test_the_observer_and_the_proxy_agree_on_the_socket_name` | observer | field access / literal construction |
| 172 | `_report` | — | EDE15_BLOCKED[1].hex, json.dumps({**fields, **overrides}).encode, json.dumps |
| 183 | `_frontend` | booted | pfb_dns_proxy.Frontend |
| 187 | `_upstream_blocks` | booted | next, csv.reader, name.endswith |
| 192 | `test_a_reported_upstream_block_is_logged_as_the_module_logs_one` | fwd_booted | _frontend(fwd_booted).relay_upstream_response, _frontend, _report, _upstream_blocks |
| 209 | `test_a_report_of_an_ordinary_response_logs_nothing` | fwd_booted | _frontend, frontend.relay_upstream_response, _report, _upstream_blocks |
| 216 | `test_a_reported_block_is_not_logged_while_the_resolver_is_not_forwarding` | booted | _frontend(booted).relay_upstream_response, _frontend, _report, _upstream_blocks |
| 222 | `test_a_report_without_a_client_is_logged_against_the_resolver` | fwd_booted | _frontend(fwd_booted).relay_upstream_response, _frontend, _report, _upstream_blocks |
| 227 | `_block_option_of_hex_size` | digits | (EDE15_BLOCKED[1] + b'a' * (digits // 2 - len(EDE15_BLOCKED[1]))).hex, len |
| 233 | `_block_with_options` | count | _report, EDE15_BLOCKED[1].hex |
| 269 | `test_a_malformed_report_is_dropped_and_the_next_good_one_is_still_logged` | fwd_booted, datagram | _frontend, frontend.relay_upstream_response, _upstream_blocks, _report, len, pytest.mark.parametrize, MALFORMED.values, MALFORMED.keys |
| 287 | `test_a_report_exactly_at_a_size_cap_is_still_logged` | fwd_booted, datagram | _frontend(fwd_booted).relay_upstream_response, _frontend, len, _upstream_blocks, pytest.mark.parametrize, _block_with_options, _report, _block_option_of_hex_size |
| 293 | `test_malformed_reports_are_warned_about_once_not_once_each` | fwd_booted, capfd | _frontend, range, frontend.relay_upstream_response, capfd.readouterr().err.splitlines, capfd.readouterr, len |
| 303 | `_row_logged` | booted, name | asyncio.to_thread, any, _upstream_blocks |
| 309 | `test_what_the_observer_sends_over_the_socket_is_logged_by_the_proxy` | fwd_booted, observer | asyncio.run, scenario |
| 312 | `test_what_the_observer_sends_over_the_socket_is_logged_by_the_proxy.scenario` | — | _frontend, frontend.serve_observer, observer.module.init_standard, shim.module_env, _upstream_response, _row_logged, frontend.stop |
| 327 | `test_the_socket_is_private_to_its_owner_and_gone_when_the_proxy_stops` | tmp_path, fwd_booted | asyncio.run, scenario, path.exists |
| 330 | `test_the_socket_is_private_to_its_owner_and_gone_when_the_proxy_stops.scenario` | — | _frontend, frontend.serve_observer, str, stat.S_ISSOCK, path.stat, stat.S_IMODE, frontend.stop |
| 343 | `test_a_stale_socket_file_from_a_previous_proxy_is_replaced` | tmp_path, fwd_booted | socket.socket, previous.bind, str, asyncio.run, scenario |
| 348 | `test_a_stale_socket_file_from_a_previous_proxy_is_replaced.scenario` | — | _frontend, frontend.serve_observer, str, socket.socket, sender.sendto, _report, _row_logged, frontend.stop |
| 361 | `test_a_file_that_is_not_a_socket_is_never_removed` | tmp_path, fwd_booted | path.write_text, pytest.raises, asyncio.run, scenario, path.read_text |
| 365 | `test_a_file_that_is_not_a_socket_is_never_removed.scenario` | — | _frontend(fwd_booted).serve_observer, _frontend, str |
| 377 | `quiet_boot` | module_dir, monkeypatch | monkeypatch.chdir, monkeypatch.setattr |
| 381 | `quiet_boot.boot_without_log_files` | directory | real_boot, monkeypatch.setattr |
| 391 | `_serving` | module_dir, during | pfb_dns_proxy.parse_args, str, asyncio.run, scenario |
| 397 | `_serving.scenario` | — | asyncio.Event, asyncio.get_running_loop().create_future, asyncio.get_running_loop, asyncio.create_task, pfb_dns_proxy.serve, asyncio.wait, task.done, task.result, ready.done, pytest.fail, during, ready.result |
| 415 | `test_the_proxy_listens_for_the_observer_in_the_module_dir_while_it_serves` | module_dir, quiet_boot | _serving, (module_dir / pfb_dns_proxy.OBSERVER_SOCKET).exists |
| 418 | `test_the_proxy_listens_for_the_observer_in_the_module_dir_while_it_serves.during` | _server | stat.S_ISSOCK, (module_dir / pfb_dns_proxy.OBSERVER_SOCKET).stat |
| 425 | `test_dns_is_served_without_upstream_block_logging_when_the_socket_cannot_be_made` | module_dir, quiet_boot, capfd | (module_dir / pfb_dns_proxy.OBSERVER_SOCKET).write_text, len, _serving, capfd.readouterr, (module_dir / pfb_dns_proxy.OBSERVER_SOCKET).read_text |
| 430 | `test_dns_is_served_without_upstream_block_logging_when_the_socket_cannot_be_made.during` | server | udp_exchange, build_query, dnswire.parse |
