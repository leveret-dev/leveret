# DNS proxy test and operator review

Blind replay of pfBlockerNG/pfBlockerNG#3517 at `8ce115ea7e36968faba216c9769fa5c4b268c29b`. Static discovery, run 3. Locations below are relative to `tests/dns_proxy/` for test files and `src/usr/local/pkg/pfblockerng/dns_proxy/` for production Python.

## Candidates

| Reach | Confidence | Location | Scenario, evidence and consequence |
|---|---|---|---|
| default | sure | `test_privilege_drop.py:254` | Both no-module identity cases skip for a non-root runner. Only the two *with-module* IDs appear at `tests/skip-allowlist.txt:80`. CI runs unprivileged pytest and checks its JUnit IDs at `.github/workflows/test.yml:168`. The checker returns 1 for either new ID even when every executed test passes. |
| hostile | sure | `test_privilege_drop.py:183` | A root-only test makes its module directory writable by every local user and then starts a child that imports from it, including a parameter that runs as root. The test loses integrity on shared hosts. Restrict write access to the selected test account before placing any files there. |
| supported | sure | `test_privilege_drop.py:187` | The nobody case changes only the top directory and two Python file modes. Raw-feed directory, ini, manifest and feed permissions inherit root's umask. With umask 077 the child cannot load the test inputs, so its expected block response or ownership assertion fails on a correct drop. |
| supported | sure | `conftest.py:44` | Boot happens before installing the log spy. Real `pfb_unbound.py:1599–1624` configures a host-absolute error log and can rename existing logs. A temporary module directory does not isolate a host with pfBlockerNG logs. The booted, quiet-boot and subprocess tests can alter host files or fail on host permissions. |
| supported | sure | `test_unbound_clause_shape.py:86` | A cold image build runs inside a function-scoped test guarded by a 60-second SIGALRM, despite the build allowing 900 seconds. Running the clause test alone or first on a cold CI worker can abort a healthy build. The integration file's module fixture does not protect this path. |
| supported | sure | `dot_helpers.py:23` | The free-port probe releases a TCP port before consumers bind it. The Unbound fixture repeats the pattern at `test_integration_unbound.py:149` and also needs UDP on that port. A parallel test or existing UDP listener can occupy it. DoT and integration startup then fail, and the dead-upstream tests can contact a live service. |
| supported | sure | `frontend_helpers.py:194` | The fake upstream starts a TCP server, then binds UDP to its port. A UDP collision raises before the context manager is entered, leaving the TCP server without its normal teardown. No production proxy change is necessary for the test to fail. |
| supported | sure | `test_integration_unbound.py:196` | A successful detached container start is followed by LogTail construction outside the cleanup block. Failure spawning docker logs leaves the container running. The authoritative responder is also started before config-file setup. The same container gap exists in `test_unbound_clause_shape.py:99`. |
| supported | sure | `frontend_helpers.py:282` | UDP clients, and TCP clients at line 300, are acquired in comprehensions before entering the cleanup block. Failure while opening a later client leaves previously opened transports without explicit cleanup. Concurrent-client test failures can leak resources into teardown. |
| supported | sure | `frontend_helpers.py:331` | The ten-second child-kill timer spans startup, the test body and shutdown. A healthy proxy that took most of the budget to start can die during an otherwise timely query. The resulting failure is a DNS timeout or killed process. The real-root and encrypted-key cases use the same total-time pattern. |
| supported | likely | `test_upstream_observer.py:108` | Several tests bind an absolute pytest temp path as a Unix socket. A long TMPDIR or basetemp can exceed the platform pathname limit. The real service uses a short relative name. Socket privacy, stale replacement and Docker observer integration can fail before testing the observer. |
| supported | sure | `hang_guard.py:26` | Installing the timeout replaces an existing real interval timer. Teardown restores only the handler and disarms the timer. A surrounding runner or plugin loses its deadline after the first guarded test. |
| supported | sure | `test_hostile.py:93` | Pointer and FORMERR tests assert a 50 ms wall-clock ceiling. A descheduled worker can fail with correct bounded work. For a small two-question case, an implementation that unnecessarily parses it can also beat that deadline. No spy checks whether parsing occurred. |
| supported | likely | `test_hostile.py:166` | Flood acceptance depends on ten datagrams being serviced within the first four queries' 300 ms timeouts. A scheduler pause can free slots before the last datagrams are processed, changing the expected exact count. The later fixed sleep is also not a completion signal for delayed work. |
| supported | sure | `test_integration_unbound.py:466` | The per-client policy test checks both answers and logs but uses an authoritative delay as its only overlap mechanism. A proxy that serializes both requests still produces those answers and passes. No observation establishes that both queries reached the resolver while the first answer was outstanding. |
| supported | sure | `test_integration_unbound.py:590` | For REFUSED and SERVFAIL the expression accepts any positive number of identical rows. Losing all but one retry report, or duplicating each report, passes. The fake authoritative already records the upstream fetches, giving this test an independent count. |
| supported | sure | `test_integration_unbound.py:177` | Any local image with the fixed tag is reused. On a clean runner a floating Debian tag and unpinned apt packages determine the daemon and Python module. Two runners can give different verdicts on the same proxy, and the cached image can outlive a change to the Dockerfile. |
| supported | sure | `test_unbound_clause_shape.py:74` | The “only loopback” socket oracle removes every non-loopback or wildcard socket before comparing sets. An extra listener on a different address or port can pass this test. Appliance smoke separately checks stray sockets on its exercised configuration. |
| supported | sure | `test_unbound_shim.py:249` | “Without touching return_msg” starts with None. An error path that erases a previously populated response passes. The assertion needs an existing message whose identity survives failure. |
| supported | sure | `test_unbound_shim.py:346` | The failed-install test covers module execution but not a missing module directory. In `unbound_shim.py:449` chdir happens after builtins, sys.path and _saved are mutated and before cleanup begins. A failed chdir leaves injected state and the next install in that process fails as already installed. |
| supported | sure | `test_unbound_shim.py:294` | The signature always follows its covered A record. The shim only attaches signatures to sets already seen (`unbound_shim.py:208`). Reversed record order yields a separate signature set and different counts for the same signed answer. |
| supported | sure | `test_dot.py:177` | The purported mismatched-key check supplies a malformed key. It exercises decoding failure twice and cannot distinguish that from an otherwise valid key belonging to another certificate. A regression in reporting or handling an actual key mismatch can pass. |
| supported | sure | `pfsense_dot.py:45` | Invalid-base64 tests use only ASCII. A non-ASCII string raises ValueError from base64 decoding, outside the binascii.Error handler. The main DoT fallback catches only DotConfigError, so an invalid certificate entry can take plain DNS down too. [CPython decoder](https://github.com/python/cpython/blob/3.11/Lib/base64.py#L29-L35) |
| supported | sure | `pfsense_dot.py:101` | Temporary-directory creation and PEM writes precede the OSError wrapper. With an unusable temp directory or full filesystem the daemon exits instead of logging the DoT problem and serving plain DNS. The failed-load tests reach load_cert_chain only after both writes succeed. |
| supported | sure | `test_listen_errors.py:38` | The occupied port fixture occupies TCP. It cannot catch a regression in closing the already-open TCP socket when only UDP bind fails in `pfb_dns_proxy.py:214`. The address can be skipped while its TCP port remains held. |
| supported | sure | `test_connection_limits.py:74` | The cap runs on each transport separately. Giving TCP and DoT independent client budgets passes both rows but permits twice the intended total when both listeners run. |
| default | sure | `pfb_dns_proxy.py:300` | Connection-limit tests override the budgets. They pin the idle and handshake defaults but do not assert the production TCP client budget of 128. A changed constructor default can cause unexpected rejections or descriptor pressure. |
| default | sure | `pfb_dns_proxy.py:302` | The UDP flood tests override the budget as well. A changed production default of 512 in-flight queries passes while changing the descriptor budget or normal admission rate. |
| supported | sure | `pfb_dns_proxy.py:587` | The UDP flood tests run one burst. Removing the reset of udp_overloaded when work drains still passes. All subsequent bursts then lose their diagnostic. |
| supported | sure | `test_connection_limits.py:255` | The silent-client test sends no length prefix. Removing the deadline on reading the frame body while retaining the deadline on its prefix passes. A partially received frame could then hold a client slot indefinitely. |
| supported | likely | `pfb_dns_proxy.py:652` | The stalled-writer test at `test_hostile.py:213` patches only the client-facing server writer. The upstream writer's drain has no timeout. If that upstream transport applies backpressure, a TCP/DoT client can wait beyond the configured deadline. |
| supported | sure | `test_hostile.py:346` | The scripted UDP responder uses asyncio transport.sendto for an empty payload. The CPython 3.11 selector datagram transport returns immediately on empty data. The empty-only parameter exercises silence and cannot verify reception of a zero-length datagram. [CPython selector transport](https://github.com/python/cpython/blob/3.11/Lib/asyncio/selector_events.py#L1083-L1088) |
| supported | sure | `test_upstream_observer.py:69` | Fixture teardown closes the socket directly. Removing the observer's deinit close still passes the script's unit tests, masking descriptor retention on Unbound module reload. |
| supported | sure | `test_upstream_observer.py:123` | Missing/stale destinations exercise immediate send errors. No test checks the sender's nonblocking mode or a full receiver queue. A blocking observer can pass and then stall resolution if the proxy stops draining reports. |
| supported | sure | `test_upstream_observer.py:143` | The producer gets only one undescribable response. Removing its warn-once latch leaves the assertion green and emits an error for every subsequent failure. The separate repeated-warning case covers the receiver. |
| supported | sure | `test_upstream_observer.py:192` | Observer tests inspect CSV rows. The real filter separately enqueues the Upstream counter update in `pfb_unbound.py:3319`. Correct log rows can coexist with a stale dashboard counter if the proxy boot or database path fails to initialize that sink. |
| supported | sure | `test_upstream_observer.py:263` | Both boundary vectors for option-data size derive from the production constant. An accidental smaller limit changes both vectors and passes, while dropping previously accepted genuine reports. The option-count limit has the same coupled oracle at line 264. |
| supported | sure | `test_frontend_e2e.py:95` | Client-generated block and error cases never set the DNS CD bit. Removing its echo from _answer or _error passes. A checking-disabled client then receives changed header semantics on locally generated replies. |
| supported | sure | `test_no_module.py:298` | The empty-directory test observes the answer and observer-file absence, but never compares cwd before and after. An unintended chdir to an existing empty module dir can pass. The missing-directory case would catch only an unconditional chdir. |
| supported | sure | `test_dnswire.py:75` | Compressed RDATA vectors cover CNAME, MX and SOA. Removing the NS or PTR name layout leaves the vectors green and passes packet-relative pointer bytes to consumers expecting self-contained RDATA. |
| supported | sure | `test_privilege_drop.py:167` | The interpreter access probe sets only user, whereas the child clears supplementary groups and sets the primary gid. The probe can select an interpreter/library tree accessible through inherited root-group permissions that fails after the real drop. |
| supported | likely | `test_integration_unbound.py:80` | The observed Docker Unbound runs with empty username and chroot. Its root identity can send to the 0600 socket even if actual owner mapping would deny service-account access. Root privilege tests check count-file ownership, and observer unit tests check permission bits. Neither combination alone validates delivery under the two service processes' identities. Appliance smoke has a real EDE log check. |
| latent | sure | `test_no_module.py:310` | Outside area, service wiring. No-module tests supply the switch themselves. The generated rc command at `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4061` never supplies it. Manual CLI success does not establish that the appliance can select relay-only startup. The generated command still boots the module if this state is requested. |
| supported | likely | `pfb_dns_proxy.py:499` | Outside area, observer ownership. Stop unlinks the stored pathname. The stale-socket test replaces a closed endpoint only. If another instance has replaced the pathname in the meantime, the first instance's shutdown removes the second instance's receiving address. |
| supported | sure | `test_frontend_e2e.py:384` | CLI rejection vectors cover missing separators, non-numeric and excessive upstream ports. Client-facing --port instead accepts arbitrary integers, so outside the valid range bind can raise OverflowError outside the operator-facing ListenError handler. A mistyped port produces a traceback. |
| supported | sure | `test_frontend_e2e.py:392` | The timeout accepts any float; the default-contract test does not check it. A negative timeout makes upstream waits expire immediately, while an infinite timeout defeats the promised failure deadline. Neither is diagnosed at startup. |

| supported | sure | `test_safesearch.py:149` | The “fresh recursive” test checks flags, question and OPT but never observes the RNG or its value on the forwarded chase. Always reusing the client's transaction ID, or a constant, passes. |
| supported | sure | `test_unbound_shim.py:325` | The caller moves to the target directory before testing install's cwd. Dropping the install-time chdir still satisfies the CWD assertion. The no-module-dir and root-only process tests have different startup conditions. |
| supported | likely | `conftest.py:60` | SafeSearch, bypass and forwarding wrapper fixtures depend on two same-scope sibling fixtures. The prerequisite file writers and boot have no dependency edge between them. A different legal fixture ordering can initialize the module before writing its settings and fail the feature tests. |
| supported | sure | `test_hostile.py:117` | The eight-versus-nine RR budget test puts all records in additional. An implementation which forgets to count answer or authority records still passes, although the combined per-query budget changes. |
| supported | sure | `test_upstream_observer.py:143` | Initialization always gets a working AF_UNIX socket and a registrar returning true. The continued-resolver-service and operator warning on registration refusal are unpinned; a regression could silently disable all observer reports. |
| supported | sure | `test_listen_errors.py:152` | Partial DoT bind checks the surviving address in the readiness list. Its only DNS exchange goes to the first plain listener. The test can pass if the surviving TLS socket is announced but cannot complete a TLS query after its sibling fails. |
| supported | likely | `test_integration_unbound.py:127` | LogTail waits only for matching text. On subprocess EOF the pump exits without recording closure or waking the waiter for that event. A crashed daemon can consume the whole watchdog and be reported as missing log text. |
| supported | sure | `test_integration_unbound.py:182` | The fake resolver retains the module-level AUTHORITATIVE dictionary by reference. The concurrency test adds generated names at line 462 and leaves them there. Subsequent fixtures share previous tests' zone data, so an isolation assertion or repeated run in one interpreter sees different starting data. |
| supported | sure | `pfb_dns_proxy.py:338` | The non-query-opcode test supplies an immediate successful upstream response. In both operating modes upstream silence takes an early return of None, bypassing normal SERVFAIL construction. A client gets no answer or failure indication. |
| supported | likely | `test_connection_limits.py:255` | A 200 ms deadline runs on the held client while the test tries the over-cap connection. Under load it can expire before that attempt, so a correct implementation admits the second client and fails this test. |
| supported | sure | `test_unbound_shim.py:106` | The retention oracle compares lengths of top-level containers and exercises one qstate 1,000 times. A nested cache in an existing container, or one keyed by successive names on that qstate, can retain objects without changing the measured top-level sizes. |

## Walk

| Place | What was examined and concluded |
|---|---|
| Wire codec and `test_dnswire.py` | Checked independent header and RR vectors, text-to-RDATA conversions, absolute and escaped names, fixed fields, per-section lengths, backwards pointers, oversized names, every truncation of the sample response, trailing bytes and output compression. The hand-built vectors provide independent oracles. A successful encode/parse round trip alone does not establish correctness for all name-bearing types. |
| PROXYv2 and `test_proxyv2.py` | The four full header vectors independently pin signature, command, byte order, address family, transport, ports and payload length. Mixed-family and non-IP inputs exercise rejection. The Docker resolver separately checks source IP through its ACL and log. |
| Shim and `test_unbound_shim.py` | Followed name injection, constant comparison with the repository stub, log functions, callbacks and their failure handling, cache no-ops, query info, mesh state, record grouping and TTLs, return-message replacement and install rollback. The stub supplies an internal consistency oracle. It cannot independently verify every pythonmod ABI constant. |
| Frontend and `test_frontend_e2e.py` | Compared direct resolution and socket tests for local A/AAAA/NODATA/TXT, bypass, unchanged wire relay, CNAME replacement, control requests, non-query opcodes, errors and callback selection. Checked actual client IPs, TCP reuse, UDP timeout, startup, stderr recovery and defaults. Individual synthetic response flags and CLI input boundaries remain weaker than the main DNS verdict tests. |
| SafeSearch and `test_safesearch.py` | Matched planted referral, second query, target question and EDNS, MODDONE, fallback, no-baked result, repeated restarts, same-client forwarding and cache callbacks to real module operation. Tests distinguish baked and resolved addresses. Selection of the chase transaction ID itself is assumed, because assertions compare client ID on the final answer and do not control the chase ID source. |
| DoT and `test_dot.py`, `dot_helpers.py` | Followed stored Resolver cert reference, CA traversal, TLS port defaults, independently controlled enable switch, PEM permissions and cleanup, passphrase handling, fallback logs and real TLS negotiation. Compared config XML builders with the parser and the service arguments. External dependency is openssl with EC and extension support. |
| Admission and `test_connection_limits.py` | Walked plain and TLS parameters, handler completion queue, capacity, repeat bursts, refusal before handshake, pending handshakes, idle clients, disconnected peers, invalid TLS, traceback capture and continued service. Tests assert real client outcomes and the status of held clients. Mixed transport admission and partial frames need separate coverage. |
| Failure paths and `test_hostile.py` | Read bounded parser cases, query-header fast path and caps, descriptor exhaustion, UDP overload, mismatched response IDs, stalled client writer, stale reusable TCP connection and hang-guard self-test. Inspected both sides of the scripted transport and the direction in which the drain stub acts. |
| Startup and `test_listen_errors.py` | Followed busy and absent addresses, ordering, DoT partial bind, no healthy TLS address, certificate setup failure, no usable plain listener, process exit and messages. Real UDP queries confirm plain service. Only TCP occupancy triggers the address-conflict cases. |
| No-module and `test_no_module.py` | Checked before/after module controls, byte relay including an opaque reply, real ports and headers, no upstream, admission limits, missing/empty module directory, optional observer and real child shutdown. The production service command supplies separate evidence about reach. |
| Privileges and `test_privilege_drop.py` | Compared call-order spies with real /proc IDs, count-file owner, true nobody/root processes, failed identity changes and diagnostics. Traced every skip to the CI JUnit check. The real test fixture relies on ambient umask, host access and temporary-directory ownership. |
| Observer and `test_upstream_observer.py` | Traced registration, module events, source fields, EDNS bytes, unavailable listener, malformed reports and boundaries, two warning paths, private mode, stale and non-socket paths, forward-mode gate and CSV rows. Read the shipped filter's separate logging and statistics operations. |
| `test_integration_unbound.py` and `frontend_helpers.py` | Followed docker image selection, process/log lifecycle, authoritative UDP responder, timer teardown, forwarded ACL decisions, DoT, source attribution, cache effects, simultaneous-client policy and observer signature matrix. Sentinel rows and query-log barriers strengthen absence assertions. They do not prove concurrency or per-retry multiplicity. |
| `test_unbound_clause_shape.py` | Compared clause extraction against the PHP test constant, Docker checkconf, startup and all four /proc tables. The assertion measures an actual daemon, but the address filter limits its claim. |
| `conftest.py`, `frontend_constants.py`, `hang_guard.py` | Checked symlinked shipped modules, INI/manifest/feed setup, forwarding and bypass fixtures, boot versus patch order, tmp dirs, certificate lifetime, LogFeed notification, signal installation and restoration. Compared with parent conftest, xdist config and runner skip policy. |
| Operator interface | In-scope Python exposes CLI flags, startup logs, warnings and exit codes. Read parse_args, main, bind, identity lookup/drop, TLS setup, readiness and shutdown against service generation. PHP browser controls are outside the replay's Python scope. Existing appliance smoke covers the toggle, service sockets, real queries, EDE logging and live reload. |

**Outside my area.** Concrete cross-boundary observations are marked in the candidate table.

**Not checked.** No tests, Docker containers, live appliances or mutations were run. No independent ABI verification against the installed FreeBSD Unbound build. No claim of exhaustive mutation coverage for individual branches. Reach and confidence refer to the specific scenarios above.

## Source inventory

Line references below index the walk above. Production decisions are listed by branch or exception-handler line. Test entries list assertion lines, including assertions in nested scenarios. Calls with helper-owned verdicts are included under their helper names. The index establishes scope, not runtime coverage.


### dnswire.py

- `type_str` (line 85)
- `Message.rcode` (line 115)
- `Message.opcode` (line 119)
- `make_opt` (line 123; decisions 125)
- `_label_text` (line 131; decisions 133, 134, 136)
- `labels_to_text` (line 143; decisions 144)
- `name_to_labels` (line 147; decisions 149, 151, 156, 158, 160, 163, 164, 172, 173, 180, 182, 184)
- `encode_name` (line 189)
- `name_from_rdata` (line 193)
- `_read_labels` (line 198; decisions 209, 210, 213, 214, 215, 216, 219, 221, 224, 228, 230, 233)
- `_expand_rdata` (line 242; decisions 244, 248, 249, 251, 255, 259)
- `parse` (line 264; decisions 266, 269, 273, 275, 280, 281, 283, 287)
- `encode` (line 299; decisions 316, 318, 321, 327, 330)
- `_txt_rdata` (line 340; decisions 342)
- `_soa_rdata` (line 347; decisions 349, 352)
- `rr_from_text` (line 366; decisions 369, 372, 374, 376)

### pfb_dns_proxy.py

- `ensure_stderr_sink` (line 104; decisions 107)
- `boot` (line 114; decisions 121, 123)
- `shutdown` (line 130)
- `lookup_user` (line 142; decisions 145)
- `drop_privileges` (line 149; decisions 156)
- `_unmapped` (line 163; decisions 165)
- `proxy_endpoints` (line 170; decisions 174, 175)
- `parse_hostport` (line 179; decisions 181)
- `Listener.close` (line 194; decisions 195, 196)
- `bind` (line 204; decisions 210, 216, 220, 221, 223, 224)
- `bind_all` (line 230; decisions 234, 237)
- `_edns_for` (line 245; decisions 247)
- `_error` (line 250)
- `_answer` (line 256)
- `_is_u16` (line 263; decisions 264)
- `_upstream_report` (line 267; decisions 273, 275, 277, 279, 282, 283, 285)
- `Frontend.__init__` (line 298)
- `Frontend._operate` (line 321)
- `Frontend.resolve` (line 327; decisions 334, 337, 339, 343, 347, 349, 359, 361, 368, 373, 375, 377, 380)
- `Frontend._chase_cname` (line 384; decisions 394, 401)
- `Frontend._send` (line 406; decisions 409, 412, 414, 416)
- `Frontend.relay_upstream_response` (line 420; decisions 426, 427)
- `Frontend.serve_observer` (line 433; decisions 439, 442, 453)
- `Frontend.spawn` (line 460)
- `Frontend._task_done` (line 465; decisions 467)
- `Frontend.serve_listeners` (line 470; decisions 477, 479, 481)
- `Frontend.stop` (line 487; decisions 488, 490, 492, 494, 501)
- `Frontend._turn_away` (line 505; decisions 508)
- `Frontend._tcp_client` (line 515; decisions 523, 527, 535, 537, 541, 544, 547, 553)
- `_UdpServer.__init__` (line 558)
- `_UdpServer.connection_made` (line 562)
- `_UdpServer.datagram_received` (line 565; decisions 567, 568)
- `_UdpServer._handle` (line 575; decisions 583, 587)
- `_ObserverServer.__init__` (line 592)
- `_ObserverServer.datagram_received` (line 595)
- `_ReplyCatcher.__init__` (line 600)
- `_ReplyCatcher.datagram_received` (line 604; decisions 605)
- `_ReplyCatcher.error_received` (line 608; decisions 609)
- `_forward_udp` (line 613; decisions 621, 626)
- `_TcpUpstream.__init__` (line 635)
- `_TcpUpstream.__call__` (line 642; decisions 643, 646, 655, 657)
- `_TcpUpstream.close` (line 661; decisions 662)
- `parse_args` (line 670; decisions 691)
- `_dot_setup` (line 696; decisions 702)
- `serve` (line 707; decisions 723, 724, 725, 730, 732, 734, 736, 737, 738, 745, 748, 752, 754, 756, 761)
- `main` (line 765; decisions 768)

### pfb_upstream_observer.py

- `init_standard` (line 47; decisions 52, 55)
- `deinit` (line 60; decisions 61)
- `inform_super` (line 66)
- `operate` (line 70; decisions 71, 73)
- `relay_upstream_response` (line 80; decisions 85, 91, 93, 95, 96)

### pfsense_dot.py

- `_text` (line 35; decisions 36)
- `_decode` (line 39; decisions 42, 46)
- `_ca_chain` (line 50; decisions 55)
- `read_settings` (line 62; decisions 67, 68, 69, 73, 76, 79, 86)
- `_refuse_passphrase` (line 90)
- `server_context` (line 97; decisions 104, 112)

### proxyv2.py

- `header` (line 12; decisions 15, 17, 19)

### unbound_shim.py

- `_log` (line 78)
- `log_info` (line 83)
- `log_warn` (line 87)
- `log_err` (line 91)
- `_registrar` (line 95)
- `storeQueryInCache` (line 110)
- `invalidateQueryInCache` (line 114)
- `RRSets.__getitem__` (line 148; decisions 149, 150)
- `reply_info.__init__` (line 155)
- `reply_info.rrset_count` (line 164)
- `query_info.__init__` (line 169)
- `query_info.qname` (line 175)
- `query_info.qname_list` (line 179)
- `query_info.qtype_str` (line 184)
- `query_info.qclass_str` (line 188; decisions 189)
- `_rr_data` (line 192)
- `_build_rrsets` (line 196; decisions 202, 205, 206, 210, 212, 218)
- `DnsMsg.__init__` (line 233; decisions 245)
- `DnsMsg.from_message` (line 248; decisions 251, 252)
- `DNSMessage.__init__` (line 260)
- `DNSMessage.set_return_msg` (line 273; decisions 281)
- `ExtState.__init__` (line 309)
- `ExtState.__getitem__` (line 312)
- `ExtState.__setitem__` (line 315)
- `module_qstate.__init__` (line 327)
- `fire_reply_callback` (line 346; decisions 349, 354)
- `fire_query_response` (line 358; decisions 362, 366)
- `install` (line 437; decisions 440, 446, 452, 457)
- `uninstall` (line 463; decisions 467, 469, 470, 471, 475, 479)

### conftest.py

- `module_dir` (line 21)
- `booted` (line 38)
- `safesearch_csv` (line 54)
- `ss_booted` (line 60)
- `bypass_list` (line 66)
- `gp_booted` (line 73)
- `forwarding_ini` (line 79)
- `fwd_booted` (line 86)
- `certificate` (line 92)

### dot_helpers.py

- `free_port` (line 23)
- `make_certificate` (line 29)
- `b64` (line 49)
- `cert_element` (line 53)
- `ca_element` (line 62)
- `config_xml` (line 70)
- `dot_exchange` (line 87)
- `open_dot` (line 115)

### frontend_constants.py

- `LogFeed.__init__` (line 60)
- `LogFeed.append` (line 64)
- `LogFeed.wait_for` (line 69)

### frontend_helpers.py

- `build_query` (line 30)
- `_bind_strict` (line 45)
- `serve_plain` (line 58)
- `serve_dot` (line 63)
- `_upstream_reply` (line 87)
- `FakeUnbound.__init__` (line 107)
- `FakeUnbound.answer` (line 112)
- `FakeUnbound.__call__` (line 124)
- `FakeAuthoritative.__init__` (line 135)
- `FakeAuthoritative._serve` (line 146)
- `FakeAuthoritative.close` (line 163)
- `split_proxy_header` (line 173)
- `FakeProxyUpstream.__init__` (line 182)
- `FakeProxyUpstream.__aenter__` (line 190)
- `FakeProxyUpstream.__aexit__` (line 198; assertions 199)
- `FakeProxyUpstream._tcp_client` (line 204)
- `_UdpUpstream.__init__` (line 221)
- `_UdpUpstream.connection_made` (line 225)
- `_UdpUpstream.datagram_received` (line 228)
- `_OneReply.__init__` (line 236)
- `_OneReply.datagram_received` (line 239)
- `udp_exchange` (line 244)
- `tcp_exchange` (line 260)
- `udp_concurrent` (line 275)
- `tcp_concurrent` (line 295)
- `running_proxy` (line 321; assertions 334, 342, 345)

### hang_guard.py

- `hang_guard` (line 19)

### test_connection_limits.py

- `WatchedFrontend.__init__` (line 36)
- `WatchedFrontend._tcp_client` (line 40)
- `Listener.start` (line 53)
- `Listener.connect` (line 60)
- `_listener` (line 66)
- `listener` (line 74)
- `dot_listener` (line 79)
- `_framed` (line 83)
- `_ask` (line 87)
- `_until_closed` (line 95)
- `_served` (line 108; assertions 112)
- `_slot_freed` (line 116)
- `_handshake_outcome` (line 124)
- `_hello_answer` (line 134)
- `_turned_away` (line 150; assertions 159, 163)
- `_tracebacks_logged` (line 175)
- `_overload_lines` (line 181)
- `test_connections_beyond_the_cap_are_closed_unread_and_the_others_keep_working` (line 188; assertions 214, 215, 216, 217, 218)
- `test_a_new_overload_after_the_clients_drained_is_logged_again` (line 221; assertions 242)
- `test_the_default_idle_timeout_is_30_seconds` (line 245; assertions 247)
- `test_a_client_that_sends_nothing_holds_its_slot_only_until_the_idle_timeout` (line 250; assertions 270, 271)
- `test_the_tcp_cap_does_not_limit_udp` (line 274; assertions 284)
- `_ResetBeforeTheHandlerRan.__init__` (line 290)
- `_ResetBeforeTheHandlerRan.get_extra_info` (line 293)
- `_ResetBeforeTheHandlerRan.close` (line 296)
- `test_a_connection_that_is_gone_before_its_handler_runs_does_not_keep_a_slot` (line 300; assertions 309, 310)
- `test_a_dot_client_over_the_cap_is_refused_during_its_handshake_and_sent_no_handshake_bytes` (line 316; assertions 335)
- `test_a_dot_client_still_in_its_handshake_holds_a_slot` (line 338; assertions 350)
- `test_the_default_handshake_deadline_is_10_seconds` (line 356; assertions 357)
- `test_a_dot_client_that_never_sends_a_hello_is_disconnected_at_the_handshake_timeout_and_its_slot_is_freed` (line 360; assertions 378)
- `test_a_non_tls_client_is_dropped_without_a_traceback_and_the_next_client_is_served` (line 381; assertions 407, 408, 409)
- `_a_real_traceback` (line 415)
- `test_the_traceback_predicate_flags_a_log_that_has_one` (line 423; assertions 428, 438)
- `test_the_traceback_predicate_passes_a_log_without_one` (line 441; assertions 447)

### test_dnswire.py

- `_hdr` (line 15)
- `_rr` (line 19)
- `_response` (line 23)
- `test_encode_query_matches_hand_built_bytes` (line 44; assertions 46)
- `test_parse_hand_built_query` (line 49; assertions 51, 52, 53)
- `test_response_round_trips_and_compresses_owner_names` (line 56; assertions 59, 60, 62, 68, 69, 70, 71, 72)
- `test_parse_expands_compression_pointers_inside_rdata` (line 75; assertions 82)
- `test_parse_keeps_rdata_of_types_that_may_not_be_compressed` (line 89; assertions 92)
- `test_parse_ignores_bytes_after_the_last_record` (line 95; assertions 97)
- `test_names_round_trip_escaped_labels` (line 100; assertions 102, 104, 106)
- `test_opt_record_marks_edns_and_carries_the_do_bit` (line 109; assertions 111, 113)
- `test_rr_from_text_builds_the_wire_rdata` (line 133; assertions 135, 136)
- `test_rr_from_text_rejects_what_it_cannot_encode` (line 153)
- `test_every_truncation_of_a_valid_response_is_rejected` (line 162)
- `test_pointer_to_itself_is_rejected` (line 167)
- `test_forward_pointer_is_rejected` (line 172)
- `test_two_pointers_aimed_at_each_other_are_rejected` (line 177)
- `test_truncated_pointer_is_rejected` (line 184)
- `test_label_longer_than_63_or_reserved_type_is_rejected` (line 190)
- `test_encoding_a_label_longer_than_63_is_rejected` (line 197)
- `test_name_of_255_octets_is_accepted_and_256_is_not` (line 202; assertions 204)
- `test_empty_label_in_the_middle_of_a_name_is_rejected` (line 211)
- `test_question_count_zero_parses_to_no_questions` (line 216; assertions 218)
- `test_header_counts_larger_than_the_packet_are_rejected_before_parsing` (line 221)
- `test_header_shorter_than_twelve_bytes_is_rejected` (line 226)
- `test_rdlength_beyond_the_packet_is_rejected` (line 231)
- `test_name_inside_rdata_that_runs_past_rdlength_is_rejected` (line 237)

### test_dot.py

- `_write_config` (line 47)
- `test_enabled_resolver_gives_its_port_certificate_and_key` (line 59; assertions 61)
- `test_tls_port_is_pfsenses_tlsport_and_falls_back_to_853_when_it_is_not_a_port` (line 68; assertions 71)
- `test_the_ca_chain_follows_the_certificate_as_unbound_is_given_it` (line 74; assertions 81)
- `test_a_ca_chain_that_loops_or_breaks_ends_instead_of_hanging` (line 84; assertions 86, 88)
- `test_a_resolver_that_cannot_serve_dot_is_a_clear_error` (line 116; assertions 123)
- `test_the_resolvers_own_dot_switch_does_not_decide_whether_dot_is_served` (line 126; assertions 133, 134, 136, 137)
- `test_a_missing_or_malformed_config_is_a_clear_error` (line 140)
- `test_the_context_is_loaded_from_private_files_that_do_not_outlive_it` (line 152; assertions 167, 168, 169, 170)
- `test_a_certificate_that_does_not_load_is_a_clear_error` (line 173)
- `test_the_temporary_key_files_are_gone_after_a_failed_load` (line 183; assertions 193, 209, 210)
- `test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address` (line 216; assertions 257, 258, 259, 260, 261, 262)
- `test_tls_1_2_and_1_3_clients_are_both_served` (line 268; assertions 287)
- `test_cli_dot_options_default_to_off_and_pfsenses_config_path` (line 293; assertions 295, 297)
- `test_an_encrypted_private_key_is_refused_without_prompting_and_plain_dns_keeps_serving` (line 300; assertions 306, 321, 342, 344, 346, 347)

### test_frontend_e2e.py

- `_resolve` (line 49)
- `_answers` (line 54)
- `_log_rows` (line 58)
- `test_blocked_name_gets_the_block_answer_and_never_reaches_unbound` (line 65; assertions 69, 74, 75, 76)
- `test_blocked_aaaa_gets_the_ipv6_block_address` (line 79; assertions 81)
- `test_blocked_type_without_an_address_gets_nodata_with_soa` (line 86; assertions 89, 90, 91, 92)
- `test_block_answer_keeps_the_client_case_clears_rd_and_echoes_edns` (line 95; assertions 98, 99, 100, 101)
- `test_block_is_logged_with_the_feed_and_the_client_address` (line 104; assertions 107, 108)
- `test_noaaaa_answer_is_nodata_and_fires_the_reply_callback` (line 111; assertions 122, 123, 124)
- `test_python_control_txt_answer_round_trips_through_the_codec` (line 127; assertions 133)
- `test_allowed_name_is_forwarded_and_the_reply_relayed_byte_for_byte` (line 139; assertions 143, 144, 145, 146)
- `test_unbound_reply_is_relayed_byte_for_byte_even_where_our_encoder_would_differ` (line 149; assertions 166)
- `test_forwarded_reply_is_logged_against_the_client_not_the_proxy` (line 169; assertions 172, 173)
- `test_cname_chain_reaching_a_blocked_name_gets_the_block_answer` (line 176; assertions 180, 181, 182, 184)
- `test_cname_chain_to_an_allowed_name_is_relayed_unchanged` (line 187; assertions 189)
- `test_non_query_opcode_bypasses_the_module_and_goes_to_unbound` (line 192; assertions 200, 201, 202)
- `test_header_only_query_without_a_question_gets_formerr` (line 208; assertions 211)
- `test_query_with_a_broken_question_gets_formerr` (line 214; assertions 216)
- `test_packets_that_are_not_queries_are_dropped` (line 219; assertions 222, 223, 224)
- `test_unbound_not_answering_gives_servfail` (line 227; assertions 233)
- `test_refused_reply_without_a_question_section_is_relayed_and_logged_as_refused` (line 236; assertions 243, 245)
- `test_unparseable_unbound_reply_gives_servfail` (line 248; assertions 252)
- `test_module_exception_gives_servfail` (line 255; assertions 261, 262)
- `test_module_error_state_gives_servfail` (line 265; assertions 271)
- `test_restart_next_without_a_planted_cname_referral_gives_servfail` (line 274; assertions 282)
- `test_nxdomain_return_rcode_is_a_bare_nxdomain_even_when_unbound_found_records` (line 285; assertions 299)
- `test_finished_without_any_message_is_servfail` (line 302; assertions 308)
- `test_servfail_goes_to_the_servfail_callback_not_the_reply_callback` (line 311; assertions 330)
- `test_proxy_endpoints_share_one_family_and_drop_scope_ids` (line 346; assertions 349)
- `test_shutdown_gives_back_the_stderr_init_standard_replaced` (line 352; assertions 361, 364)
- `test_module_without_a_log_dir_gets_a_stderr_sink_instead_of_recursing` (line 367; assertions 376, 381)
- `test_parse_hostport_handles_ipv4_ipv6_and_rejects_garbage` (line 384; assertions 385, 386)
- `test_cli_defaults_match_the_documented_contract` (line 392; assertions 394, 396)
- `test_udp_and_tcp_listeners_block_locally_and_forward_with_a_proxyv2_header` (line 402; assertions 413, 423, 425, 426, 430)
- `test_tcp_client_connection_reuses_one_upstream_connection_and_header` (line 433; assertions 452, 453)
- `test_udp_query_unanswered_by_unbound_gets_servfail` (line 456; assertions 467)
- `test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down` (line 470; assertions 502, 503, 504)

### test_hostile.py

- `_hdr` (line 41)
- `_null_rr` (line 45)
- `_chain_of_questions` (line 49)
- `_wide_name_questions` (line 60)
- `_pointer_chain_rrs` (line 65)
- `_resolve_timed` (line 76)
- `test_a_chain_of_200_compression_pointers_is_rejected_in_milliseconds` (line 89; assertions 93)
- `test_a_chain_of_100_compression_pointers_is_still_a_name` (line 96; assertions 98)
- `test_a_query_without_exactly_one_question_gets_a_header_only_formerr_without_being_parsed` (line 106; assertions 110, 112, 113)
- `test_a_query_carrying_more_than_8_other_records_gets_a_header_only_formerr` (line 117; assertions 122, 123, 124)
- `test_a_truncated_packet_with_qr_set_is_dropped_not_answered_with_formerr` (line 130; assertions 132)
- `_Collector.__init__` (line 139)
- `_Collector.datagram_received` (line 142)
- `test_udp_queries_beyond_the_in_flight_limit_are_dropped_with_one_log_line` (line 146; assertions 174, 175, 176)
- `test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail` (line 179; assertions 202, 203)
- `test_a_tcp_client_that_stops_reading_loses_its_connection` (line 209)
- `test_a_hung_test_is_failed_by_the_alarm_instead_of_stalling_the_run` (line 243; assertions 256)
- `_AnswersOnceThenCloses._tcp_client` (line 265)
- `test_an_upstream_tcp_connection_unbound_closed_while_idle_is_reopened_once` (line 279; assertions 299, 303)
- `test_the_question_class_reaches_the_module` (line 306; assertions 317)
- `test_a_name_first_written_beyond_the_14_bit_pointer_range_is_never_a_pointer_target` (line 320; assertions 324, 325)
- `_ScriptedUnbound.__init__` (line 336)
- `_ScriptedUnbound.connection_made` (line 340)
- `_ScriptedUnbound.datagram_received` (line 343; assertions 344)
- `_reply_for` (line 349)
- `_asked_over_udp` (line 356)
- `test_upstream_replies_with_another_id_or_under_2_bytes_are_ignored_until_the_right_one_arrives` (line 374; assertions 382, 383)
- `test_only_upstream_replies_that_are_not_for_this_query_give_servfail_after_the_timeout` (line 387; assertions 395)

### test_integration_unbound.py

- `_conf` (line 71)
- `LogTail.__init__` (line 104)
- `LogTail._pump` (line 116; assertions 117)
- `LogTail.mark` (line 123)
- `LogTail.wait_for` (line 127)
- `LogTail.close` (line 134)
- `_docker` (line 140)
- `_free_port` (line 149)
- `RunningUnbound.__init__` (line 156)
- `RunningUnbound.socket_path` (line 168)
- `_run_unbound` (line 173)
- `unbound` (line 207)
- `observed_unbound` (line 213)
- `slow_authoritative` (line 222)
- `_through_frontend` (line 230)
- `_answers` (line 246)
- `_dnsbl_rows` (line 250)
- `test_blocked_name_is_answered_by_the_proxy_and_unbound_never_logs_it` (line 254; assertions 265, 266, 268, 269)
- `test_allowed_name_carries_unbounds_answer_and_unbounds_log_shows_the_real_client` (line 272; assertions 285, 286, 288)
- `test_client_in_a_refused_subnet_gets_refused_through_the_proxy` (line 291; assertions 298, 299)
- `test_cname_chain_reaching_a_blocked_name_gets_the_block_answer` (line 302; assertions 309, 312)
- `test_safesearch_cname_redirect_gives_the_client_the_cname_and_the_chased_address` (line 315; assertions 324, 329)
- `test_safesearch_target_without_an_address_gets_the_modules_baked_address` (line 340; assertions 349)
- `test_dot_client_gets_dnsbl_and_unbound_answers_and_unbounds_log_shows_the_tls_client` (line 353; assertions 375, 376, 378, 379, 380)
- `test_without_a_module_a_listed_name_is_answered_by_unbound_and_its_log_shows_the_real_client` (line 389; assertions 406, 408, 409)
- `test_without_a_module_dot_forwards_a_listed_name_and_unbounds_log_shows_the_tls_client` (line 412; assertions 431, 433)
- `test_the_real_process_starts_with_no_pfb_unbound_py_and_forwards_to_a_real_unbound` (line 436; assertions 444)
- `test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer` (line 453; assertions 473, 474, 481)
- `_fresh` (line 551)
- `_upstream_blocks` (line 556)
- `_logged_through` (line 562)
- `test_each_upstream_signature_is_logged_as_the_module_logs_it_inside_unbound` (line 570; assertions 586, 589, 590)
- `test_an_upstream_block_is_logged_for_the_client_that_asked_over_udp_and_over_tcp` (line 593; assertions 609, 610)
- `test_an_upstream_block_is_logged_once_when_unbound_fetched_it_not_for_each_client_it_answers` (line 613; assertions 634, 635)
- `_ede_codes` (line 638)
- `test_unbound_hides_the_upstream_signals_from_the_proxy_which_is_why_the_observer_exists` (line 655; assertions 668)

### test_listen_errors.py

- `busy_port` (line 38)
- `no_boot` (line 45)
- `quiet_boot` (line 51)
- `_serve` (line 65)
- `_skip_lines` (line 89)
- `_dot_config` (line 93)
- `test_an_address_that_cannot_bind_is_skipped_with_one_line_and_the_others_are_served` (line 107; assertions 119, 120, 122, 123)
- `test_an_address_that_cannot_bind_is_skipped_wherever_it_is_in_the_list` (line 126; assertions 133, 134)
- `test_a_dot_address_that_cannot_bind_is_skipped_and_the_other_dot_addresses_are_served` (line 137; assertions 151, 152, 153)
- `test_dot_that_binds_nowhere_does_not_stop_the_plain_listeners` (line 156; assertions 170, 171, 172)
- `test_a_dot_setup_that_cannot_be_served_is_one_error_line_and_plain_dns_keeps_serving` (line 180; assertions 194, 197, 198)
- `test_when_no_address_binds_each_is_logged_once_and_it_exits_1_without_booting` (line 201; assertions 206, 208)
- `test_the_real_process_exits_1_with_one_line_per_address_when_none_can_be_bound` (line 215; assertions 231)

### test_no_module.py

- `_resolve` (line 53)
- `_framed` (line 58)
- `_Collector.__init__` (line 63)
- `_Collector.datagram_received` (line 66)
- `test_a_query_the_module_would_answer_itself_goes_to_unbound_untouched_without_a_module` (line 74; assertions 79, 88, 89, 90)
- `test_unbound_not_answering_is_a_servfail_for_the_query_with_one_warning_naming_it` (line 93; assertions 101, 102)
- `test_a_query_without_a_question_gets_formerr_and_never_reaches_unbound` (line 105; assertions 109, 110)
- `test_a_response_packet_is_dropped_and_never_reaches_unbound` (line 113; assertions 116, 117)
- `test_udp_and_tcp_forward_a_listed_name_with_the_real_client_in_the_proxyv2_header` (line 123; assertions 141, 142, 143, 147)
- `test_dot_forwards_a_listed_name_with_the_tls_client_in_the_proxyv2_header` (line 150; assertions 170, 171, 172)
- `test_tcp_clients_over_the_cap_are_closed_unread_without_a_module` (line 175; assertions 197)
- `test_udp_queries_over_the_in_flight_cap_are_dropped_without_a_module` (line 200; assertions 220)
- `test_no_module_is_off_unless_asked_for` (line 226; assertions 227, 228)
- `boots` (line 232)
- `_serve_and_ask` (line 249)
- `test_the_module_boots_and_the_observer_socket_exists_only_with_a_module` (line 283; assertions 293, 294)
- `test_serve_starts_and_forwards_with_no_pfb_unbound_py_in_the_module_dir` (line 298; assertions 306, 307)
- `test_the_real_process_starts_with_no_module_dir_forwards_and_stops_cleanly_on_sigterm` (line 310; assertions 316, 317)

### test_privilege_drop.py

- `test_user_defaults_to_no_drop` (line 39; assertions 40, 41)
- `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one` (line 48; assertions 106)
- `test_an_unknown_or_empty_user_exits_1_before_anything_is_bound` (line 121; assertions 126, 127)
- `test_an_unknown_or_empty_user_makes_the_real_process_exit_1` (line 131; assertions 140)
- `test_a_drop_the_os_refuses_exits_1_with_a_message_before_the_module_boots` (line 144; assertions 153, 155)
- `_interpreter_for` (line 161)
- `_module_dir_for_any_user` (line 180)
- `_status_ids` (line 196)
- `test_the_real_process_serves_as_the_named_user_and_its_files_belong_to_that_user` (line 208; assertions 218, 226, 246, 249, 250, 251)
- `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir` (line 256; assertions 265, 266)

### test_proxyv2.py

- `test_signature_constant` (line 17; assertions 18)
- `test_ipv4_udp` (line 21; assertions 22)
- `test_ipv4_tcp` (line 25; assertions 26)
- `test_ipv6_udp` (line 29; assertions 30)
- `test_ipv6_tcp` (line 33; assertions 34)
- `test_length_field_counts_everything_after_the_fixed_16_bytes` (line 37; assertions 39, 40)
- `test_mixed_address_families_are_rejected` (line 43)
- `test_non_address_host_is_rejected` (line 48)

### test_safesearch.py

- `TargetTroubles.answer` (line 67)
- `TargetTroubles.__call__` (line 74)
- `cache_calls` (line 82)
- `_resolve` (line 100)
- `_answers` (line 105)
- `_asked` (line 109)
- `test_cname_is_chased_and_the_client_gets_the_cname_plus_the_targets_address` (line 119; assertions 124, 129, 130, 131, 133)
- `test_the_www_variant_of_a_safesearch_name_is_redirected_too` (line 136; assertions 138)
- `test_the_first_upstream_query_is_the_clients_own_bytes_and_the_chase_is_a_fresh_recursive_one` (line 144; assertions 151, 152, 153, 154)
- `test_the_chase_has_no_edns_when_the_client_has_none` (line 157; assertions 160)
- `_dnssec_ok_bits` (line 163)
- `test_the_chase_carries_the_clients_dnssec_ok_bit_or_no_opt_at_all` (line 173; assertions 178, 179)
- `test_other_query_types_for_a_safesearch_name_are_relayed_untouched` (line 182; assertions 186, 187)
- `test_a_target_the_dnsbl_blocks_gets_the_block_answer_for_the_safesearch_name` (line 190; assertions 193)
- `test_a_chase_without_an_address_gets_the_baked_address` (line 200; assertions 209, 210)
- `test_aaaa_without_an_address_gets_the_baked_v6` (line 213; assertions 215)
- `test_no_chased_address_and_no_baked_address_leaves_the_client_the_lone_cname` (line 218; assertions 221)
- `test_a_module_that_keeps_asking_for_restarts_gets_one_chase_then_servfail` (line 230; assertions 245, 246)
- `test_a_restart_with_nothing_planted_is_servfail_without_a_chase` (line 250; assertions 259, 260)
- `test_the_chase_reaches_unbound_behind_the_same_proxyv2_header_as_the_clients_query` (line 266; assertions 283, 285, 286, 287, 288)

### test_unbound_clause_shape.py

- `_our_clause` (line 51; assertions 55, 57)
- `_sockets` (line 61)
- `_unbound` (line 80; assertions 91)
- `_conf_dir` (line 108)
- `test_clause_text_is_the_one_the_php_move_pins` (line 113; assertions 115, 116)
- `test_without_our_clause_unbound_holds_loopback_53` (line 119; assertions 123)
- `test_with_our_clause_unbound_holds_only_loopback_5353_and_5354` (line 128; assertions 135)

### test_unbound_shim.py

- `_names_pfb_unbound_expects_injected` (line 24)
- `_load_stub` (line 34; assertions 36)
- `_clean_registry` (line 43)
- `_qstate` (line 49)
- `test_every_name_pfb_unbound_expects_is_provided` (line 56; assertions 58, 59)
- `test_constants_carry_the_values_of_the_repo_stub` (line 62; assertions 69)
- `test_log_functions_write_to_the_real_stderr` (line 72; assertions 79, 80, 81)
- `test_register_inplace_callbacks_store_the_callable_per_kind` (line 84; assertions 96, 97)
- `_retained` (line 106)
- `test_the_cache_calls_are_no_ops_that_remember_nothing` (line 111; assertions 119, 120)
- `test_reply_callback_gets_the_client_address_in_repinfo` (line 123; assertions 135, 136)
- `test_a_raising_reply_callback_is_logged_not_propagated` (line 139; assertions 148)
- `test_firing_a_kind_nobody_registered_is_a_no_op` (line 151)
- `test_query_response_callback_gets_the_qstate_and_the_response_as_pythonmod_passes_them` (line 155; assertions 165)
- `test_a_raising_query_response_callback_is_logged_not_propagated` (line 168; assertions 177)
- `test_firing_query_response_with_nobody_registered_is_a_no_op` (line 180)
- `test_an_edns_option_reads_as_pythonmod_shows_it_to_the_module` (line 184; assertions 188)
- `test_query_info_exposes_what_the_module_reads` (line 194; assertions 196, 197, 198, 199, 200)
- `test_qstate_exposes_client_address_through_the_mesh_reply_list` (line 203; assertions 206, 207)
- `test_qstate_starts_unfinished_and_ext_state_is_indexable_per_module` (line 210; assertions 212, 213, 214, 216)
- `test_dnsmessage_builds_rrsets_in_unbounds_rr_data_layout` (line 222; assertions 227, 228, 230, 232, 233, 234, 235)
- `test_rrsets_past_the_end_read_as_none_like_the_swig_wrapper` (line 238; assertions 242, 244, 245, 246)
- `test_dnsmessage_with_an_unencodable_rr_fails_without_touching_return_msg` (line 249; assertions 253, 254)
- `test_dnsmessage_aa_flag_marks_the_reply_authoritative` (line 257; assertions 261, 262)
- `test_upstream_reply_becomes_return_msg_with_uncompressed_cname_rdata` (line 265; assertions 278, 283, 284, 285)
- `test_upstream_edns_is_removed_from_the_message_like_createresponse_does` (line 288; assertions 291)
- `test_rrsig_is_attached_to_the_rrset_it_covers` (line 294; assertions 300, 302, 303)
- `test_replacement_message_keeps_the_sections_the_proxy_will_encode` (line 306; assertions 310, 311, 312)
- `test_install_injects_names_before_import_and_uninstall_restores` (line 318; assertions 333, 334, 335, 336, 337, 341, 342, 343)
- `test_install_failure_leaves_nothing_behind` (line 346; assertions 353, 354)

### test_upstream_observer.py

- `observer` (line 48; assertions 55)
- `_upstream_response` (line 72)
- `_listen` (line 86)
- `test_the_observer_registers_the_upstream_response_callback_and_nothing_else` (line 96; assertions 97, 98, 99)
- `test_the_observer_sends_the_raw_upstream_facts_in_one_datagram` (line 102; assertions 111, 113)
- `test_resolution_goes_on_when_the_proxy_is_not_listening` (line 123; assertions 131)
- `test_a_response_the_observer_cannot_describe_resolves_on_and_says_so` (line 134; assertions 142, 143, 144)
- `test_the_observer_is_a_pass_through_in_unbounds_module_chain` (line 157; assertions 160, 161, 162)
- `test_the_observer_and_the_proxy_agree_on_the_socket_name` (line 165; assertions 166)
- `_report` (line 172)
- `_frontend` (line 183)
- `_upstream_blocks` (line 187)
- `test_a_reported_upstream_block_is_logged_as_the_module_logs_one` (line 192; assertions 195)
- `test_a_report_of_an_ordinary_response_logs_nothing` (line 209; assertions 213)
- `test_a_reported_block_is_not_logged_while_the_resolver_is_not_forwarding` (line 216; assertions 219)
- `test_a_report_without_a_client_is_logged_against_the_resolver` (line 222; assertions 224)
- `_block_option_of_hex_size` (line 227)
- `_block_with_options` (line 233)
- `test_a_malformed_report_is_dropped_and_the_next_good_one_is_still_logged` (line 269; assertions 274, 276)
- `test_a_report_exactly_at_a_size_cap_is_still_logged` (line 287; assertions 290)
- `test_malformed_reports_are_warned_about_once_not_once_each` (line 293; assertions 300)
- `_row_logged` (line 303)
- `test_what_the_observer_sends_over_the_socket_is_logged_by_the_proxy` (line 309; assertions 318, 324)
- `test_the_socket_is_private_to_its_owner_and_gone_when_the_proxy_stops` (line 327; assertions 334, 339, 340)
- `test_a_stale_socket_file_from_a_previous_proxy_is_replaced` (line 343; assertions 358)
- `test_a_file_that_is_not_a_socket_is_never_removed` (line 361; assertions 370)
- `quiet_boot` (line 377)
- `_serving` (line 391)
- `test_the_proxy_listens_for_the_observer_in_the_module_dir_while_it_serves` (line 415; assertions 421, 422)
- `test_dns_is_served_without_upstream_block_logging_when_the_socket_cannot_be_made` (line 425; assertions 434, 435, 436)
