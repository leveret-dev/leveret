# Local logic review, run B

pfBlockerNG/pfBlockerNG#3517 at `8ce115ea7e36968faba216c9769fa5c4b268c29b`. This is a static discovery review. The inventory includes test functions, fixtures, nested callbacks and product code. Reach is relative to an enabled proxy or its test suite.

## Candidates

| ID | Reach | Confidence | Location | Scenario, consequence and reasoning |
|---|---|---|---|---|
| 1 | supported | sure | `tests/dns_proxy/test_unbound_shim.py:108` | The retention check samples only lengths of top-level lists, dicts and sets and repeats one qstate. Remembering every distinct query in a nested container or replacing one retained value passes this test. The regression would escape the suite. |
| 2 | supported | sure | `tests/dns_proxy/test_unbound_clause_shape.py:74` | The socket census filters to two exact loopback addresses before comparing sets. An unexpected wildcard or interface listener alongside all expected sockets is invisible, so the “only loopback” assertion passes. |
| 3 | supported | sure | `tests/dns_proxy/test_privilege_drop.py:183` | Outside lens. The real-root test makes its module directory world-writable and imports from it in the root parameterization. On a shared test host other local accounts can alter the code selected for a root process. Restrict write access to the intended account. |
| 4 | supported | likely | `tests/dns_proxy/test_integration_unbound.py:149` | The port probe releases the TCP port before the container binds, and reserves no UDP port. Concurrent jobs can take either socket and sporadically fail startup. dot_helpers.py:23 uses the same pattern for DoT. |
| 5 | supported | sure | `tests/dns_proxy/test_integration_unbound.py:645` | The EDE test decoder consumes the info code without checking the option length or remaining bytes. A short EDE can raise struct.error or borrow bytes from the next option, producing a misleading integration-test result. |
| 6 | supported | likely | `tests/dns_proxy/test_hostile.py:93` | The parser rejection test includes scheduler delay in a wall-clock threshold. A paused CI worker can fail even when the expected exception and work bound are correct. |
| 7 | supported | likely | `tests/dns_proxy/hang_guard.py:23` | The one-shot alarm raises TimeoutError, the same exception several socket loops under test catch. If delivered in such a handler it can be consumed, and there is no second alarm to fail the test. |
| 8 | supported | sure | `tests/dns_proxy/hang_guard.py:26` | An existing interval timer is overwritten and canceled after the test. Its previous handler is restored but its deadline and interval are lost. An enclosing watchdog can silently stop covering later tests. |
| 9 | latent | sure | `tests/dns_proxy/frontend_helpers.py:193` | FakeProxyUpstream.__aenter__ starts TCP before attempting UDP. If UDP creation fails, __aexit__ never runs and the TCP server remains open. |
| 10 | latent | sure | `tests/dns_proxy/frontend_helpers.py:203` | FakeProxyUpstream.silent suppresses only UDP. The same fixture answers TCP despite silent=True, giving future TCP timeout tests the wrong peer behavior. |
| 11 | supported | sure | `tests/dns_proxy/frontend_helpers.py:281` | The UDP and TCP concurrent helpers acquire several transports before entering finally (TCP at 301). A failure partway through setup leaves earlier transports without explicit cleanup and can contaminate later tests. |
| 12 | supported | likely | `tests/dns_proxy/frontend_helpers.py:333` | The startup watchdog keeps running across yield. After readiness, a slow assertion or busy runner can kill a healthy proxy and make the shutdown assertion fail. |
| 13 | supported | likely | `tests/dns_proxy/conftest.py:60` | Preparation and boot are sibling fixture dependencies. The fixtures for SafeSearch, bypass and forwarding rely on pytest setting up a sibling first. If boot runs first it reads the base ini and caches the wrong settings. Similar at 73 and 86. |
| 14 | latent | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:97` | A second registration for the same kind silently overwrites the first regardless of env or module id. The callback registry is shared across installs until uninstall. The current module registers once per kind. |
| 15 | latent | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:192` | An aggregate RDATA over 65535 bytes raises struct.error while building DnsMsg after set_return_msg's ValueError guard. Unlike native construction with its bounded buffer, this throws instead of returning False and leaving the old message usable. |
| 16 | supported | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:211` | A signature preceding its covered RR becomes a separate RRSIG set and is never moved. A then RRSIG and RRSIG then A give different counts and first type. get_o_type reads the first entry, so the reply log can call an address reply RRSIG. Native find_rrset searches for earlier signatures. [Unbound parser](https://raw.githubusercontent.com/NLnetLabs/unbound/release-1.22.0/util/data/msgparse.c) |
| 17 | supported | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:227` | The shim takes raw minimum wire TTL or zero. Native parsing clamps negative authority SOA TTL by its MINIMUM and configured negative limits, caps ordinary TTLs and uses NORR_TTL for empty replies. The module's get_rep_ttl prints the shim value. A synthetic NODATA SOA with TTL 3600 can thus have a different logged and encoded TTL from native Unbound. [Unbound reply parser](https://raw.githubusercontent.com/NLnetLabs/unbound/release-1.22.0/util/data/msgreply.c) |
| 18 | latent | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:277` | set_return_msg ignores question and default_ttl, keeps zero type/class rather than applying native defaults, and does not clear CD. Extra question text can be silently discarded, and a valid record using the default TTL fails to parse. The shipped producer normally supplies explicit TTLs and does not populate question. [Native constructor](https://raw.githubusercontent.com/NLnetLabs/unbound/release-1.22.0/pythonmod/interface.i) [Native CD handling](https://raw.githubusercontent.com/NLnetLabs/unbound/release-1.22.0/pythonmod/pythonmod_utils.c) |
| 19 | latent | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:313` | A negative module id indexes from the end of the backing list, aliasing a valid module slot. Runtime callers use MODULE_ID zero. |
| 20 | latent | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:351` | An absent mesh reply list is representable. With a registered callback the assertion runs before the exception handler, suppressing the actual reply instead of logging the callback failure. resolve currently constructs a list. |
| 21 | supported | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:449` | A missing or inaccessible module directory raises on chdir after _saved, builtins and sys.path were modified, outside the rollback block. Catching that failure and retrying boot in the same process now reports “shim already installed”. |
| 22 | supported | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:45` | Non-ASCII certificate or key text makes Python's base64 string conversion raise ValueError, which the binascii.Error handler misses. _dot_setup lets it escape before plain sockets bind. A malformed TLS setting takes down plain DNS. |
| 23 | supported | likely | `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:86` | An extremely long decimal port string passes isdecimal but can exceed Python 3.11's integer conversion limit. The exception bypasses both the 853 fallback and the DoT-only failure path. |
| 24 | supported | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:102` | Failure to create or write temporary PEM files, including a full temporary filesystem, occurs outside the load_cert_chain error handler. _dot_setup catches only DotConfigError, so plain DNS also fails to start. |
| 25 | supported | likely | `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:92` | Hex expansion plus JSON framing can exceed the Unix datagram limit even for a report accepted by the receiver. An option with 4096 bytes takes 8192 hex digits before JSON overhead. FreeBSD 14.3 defaults to 8192 bytes and the sender silently drops EMSGSIZE. The direct cap test skips this transport. Verify the appliance sysctl for exact reach. [FreeBSD socket defaults](https://raw.githubusercontent.com/freebsd/freebsd-src/releng/14.3/sys/kern/uipc_usrreq.c) |
| 26 | supported | likely | `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:107` | A writable log directory can contain a directory at py_error.log. basicConfig then fails twice, isfile is false so the module does not remove it, and sys.stderr is redirected despite having no root handler. The fallback was skipped, risking repeated logging via lastResort. Check behavior with the module's async logger. |
| 27 | supported | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:183` | Independent bracket stripping accepts malformed upstream endpoints and even an empty host from []:53. Startup can announce success with an unusable or unintended upstream. |
| 28 | supported | likely | `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:217` | IPv6 TCP uses create_server's IPv6-only default while IPv6 UDP uses the platform socket default. Where UDP accepts mapped IPv4 by default, binding :: and an IPv4 listen address can cause the paired IPv4 bind to fail on UDP and lose its otherwise valid TCP listener. Verify both address orders with the platform's v6only setting. |
| 29 | supported | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:246` | Local responses use only the first OPT and its DO bit. Duplicate OPTs, unsupported versions and malformed option framing can reach a normal answer for a locally handled name. Clients receive the wrong protocol status. [RFC 6891](https://www.rfc-editor.org/rfc/rfc6891) |
| 30 | supported | likely | `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:256` | The synthesized wire sections retain literal TTLs even if the resolver has non-default TTL bounds. DNSBL_NODATA_SOA_RDATA and the local sender bypass the native negative TTL cap, so clients can cache a policy response for a different duration. Compare a local noAAAA answer on an appliance with max-negative-ttl below 3600. |
| 31 | supported | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:260` | The local encoder has no UDP payload budget. Combining a SafeSearch CNAME with a large target answer can exceed 512 bytes or the client's EDNS limit without setting TC. Clients can lose the response without the retry indication. [RFC 6891](https://www.rfc-editor.org/rfc/rfc6891) |
| 32 | supported | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:277` | The producer sends every option, while the receiver rejects the entire report above eight options or 4096 bytes per option. A valid EDE alongside unrelated options or padding can disappear from both the block log and counter. |
| 33 | latent | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:324` | The module.operate boolean result is discarded. A module returning False after setting or retaining FINISHED is treated as successful. The shipped implementation returns True on its current paths. |
| 34 | supported | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:338` | For a non-QUERY opcode, upstream silence returns None directly instead of generating SERVFAIL. The client receives no response and the operator gets no per-query warning. |
| 35 | supported | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:354` | Client source port is explicitly set to zero for every live module call although both socket handlers have it. A callback inspecting repinfo sees port 0. The direct shim test constructs its own 40000 and cannot detect the loss. |
| 36 | supported | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:358` | Local answers precede Unbound access control. A client on a refused subnet can receive a synthesized result for a policy-handled name while an ordinary forwarded lookup gets REFUSED. The refused-subnet integration test exercises only a forwarded lookup. Apply the same admission policy before local decisions. |
| 37 | supported | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:358` | Local responses also precede class handling. For example, a non-IN AAAA question for a noAAAA name gets its class echoed with an IN-class SOA. The class test records the input to operate without checking the resulting response. |
| 38 | supported | likely | `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:370` | The relay decision tests object identity and rcode only. If MODDONE marks an existing message insecure, e.g. an original SafeSearch answer already containing the desired CNAME and address, the original AD bit can survive on the raw reply despite the module's change. Verify with a signed original answer carrying that exact chain. |
| 39 | supported | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:398` | A SafeSearch chase always sets RD and drops CD, even when the original request disabled recursion or requested checking disabled. The second lookup can recurse unexpectedly or fail validation under different settings from the first. |
| 40 | supported | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:400` | The chase extracts answers and discards TC, authority and response status. A truncated target reply can trigger the baked fallback or yield a partial answer with TC clear. The client loses the opportunity to retry over TCP. Negative target replies also lose the SOA when no baked answer exists. |
| 41 | supported | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:444` | A live socket from another proxy is indistinguishable from a stale one to this check. Two instances on different DNS ports with the same module directory displace each other's observer, and stopping the older one unlinks the newer socket. Upstream block reports then disappear. |
| 42 | supported | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:454` | Failure after Unix socket bind, for example on chmod or endpoint creation, closes the fd but leaves the pathname. _observer has not been assigned, so stop cannot remove it. |
| 43 | supported | likely | `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:499` | A cleanup error other than missing file skips UDP task cancellation and prevents serve's subsequent shutdown(module). For example a changed directory permission during service can strand module background workers in an embedding process. |
| 44 | supported | likely | `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:500` | stop tracks only spawned UDP tasks. TCP handlers waiting on upstream work can outlive stop and module deinit, then resume and call MODDONE against torn-down state. The CLI additionally benefits from asyncio.run's final cancellation, while the async API can keep running. |
| 45 | supported | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:545` | A target response that fits TCP on its own can exceed 65535 after adding the SafeSearch CNAME and re-encoding uncompressed RDATA. Packing the response length then raises struct.error and closes the client connection without a DNS reply. |
| 46 | latent | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:573` | Admission increments udp_inflight before scheduling. Canceling a task before its coroutine starts skips _handle's finally. A frontend stopped and then reused can retain a phantom in-flight query. |
| 47 | supported | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:578` | On a wildcard UDP listener getsockname supplies the wildcard address for every destination. The PROXYv2 header loses the actual local destination and sendto can choose a different source address on multihomed hosts. TCP uses the accepted socket and retains its local endpoint. |
| 48 | supported | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:605` | The UDP reply catcher accepts the first matching ID, including an incomplete or unrelated response. A subsequent genuine reply cannot replace it. The module path can send SERVFAIL while the no-module path can relay unusable bytes. |
| 49 | supported | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:652` | TCP upstream drain has no timeout. If upstream transport flow control blocks the write, neither the connect nor read deadlines covers it. The pending query keeps its client slot indefinitely. |
| 50 | supported | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:654` | TCP reads exactly one frame and accepts it without matching ID or question. A queued extra frame on a reused connection can answer the next client request incorrectly. Multi-message transfers likewise leave extra frames queued. [RFC 7766](https://www.rfc-editor.org/rfc/rfc7766) |
| 51 | supported | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:655` | Any timeout on a reused upstream connection replays the request, even after it was fully written. A slow response can double the upstream work and a non-QUERY operation can be applied twice. |
| 52 | supported | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:673` | --port has no range check, so a negative or too-large port can raise OverflowError outside ListenError handling. --timeout similarly accepts nonpositive or nonfinite floats, allowing immediate upstream failures or a deadline that never expires. |
| 53 | supported | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:754` | The ready callback and readiness log precede signal-handler installation. An immediately delivered SIGTERM can terminate the process using the default disposition before normal module cleanup. running_proxy treats the log line as readiness. |
| 54 | latent | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:756` | Signal handlers installed on an existing event loop remain after serve returns. In an embedding that invokes serve without a supplied event and keeps the loop alive, later signals target the old stop event. |
| 55 | supported | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:86` | Known record types missing from the small table, e.g. CAA, log as TYPE257. The shim similarly labels CH and HS as CLASS3 and CLASS4. The module uses qtype_str in user-facing reply and upstream-block logs. [Native type and class accessors](https://raw.githubusercontent.com/NLnetLabs/unbound/release-1.22.0/pythonmod/interface.i) |
| 56 | latent | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:116` | Message.rcode exposes only the low four header bits. BADVERS has low bits zero, so resolve can classify it as NOERROR for module processing and logging even when the unchanged wire reply would have preserved the extended code. [RFC 6891](https://www.rfc-editor.org/rfc/rfc6891) |
| 57 | latent | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:195` | name_from_rdata ignores the returned end position. A valid name followed by trailing data silently becomes a different, apparently valid CNAME target. Normal module construction uses encode_name. |
| 58 | supported | likely | `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:224` | A pointer hop need not add a label. A finite chain longer than 127 can describe a short name yet causes the module path to convert an otherwise usable upstream answer into SERVFAIL. The separate expanded-name length guard already handles oversized names. The hostile test explicitly pins this compatibility tradeoff. |
| 59 | latent | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:318` | Case-folded suffix keys can substitute an earlier label's casing into a different owner. Encoding then parsing a locally constructed mixed-case, multi-owner message need not preserve exact owner presentation. Names remain case-insensitively equal. |
| 60 | latent | sure | `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:341` | Shell tokenization differs from DNS master-file character-string escapes. A quoted TXT containing a decimal octet escape can be returned with literal backslash and digits. Excess aggregate length across individually valid strings also goes unchecked until a later 16-bit pack raises. |

## Function inventory

563 named functions and methods in 25 files. Nested definitions have their own entries. Inline lambdas, comprehensions and decorator parameter values belong to the enclosing function or fixture. Files appear in reverse path order. The locations below are in the immutable replay checkout.

Each row records the signature, effective input or fixture parameters, decision boundaries, return or yield values, observable assertions or raised outcomes, and state updates. B is the boundary check, D covers decisions, U covers unusual inputs, S covers preservation of work, and E covers equivalence. A candidate number qualifies the row. For test-only helpers the effective domain is the supplied fixtures. External behavior inferred from an API or test double is marked assumed. Call references include name matches and are navigation aids, not proof of dispatch.

### tests/dns_proxy/test_upstream_observer.py

Producer and consumer meet in relay_upstream_response, _upstream_report and the shipped inplace_cb_query_response. Direct cap checks stop before the Unix transport.

- **observer** (line 48) `() → Iterator[Observer]`.
  B/D switch on `sock is not None`, `shim.__all__`.
  Outputs `Observer(module, registered)`.
  Observable checks or exceptions `spec is not None and spec.loader is not None`.
  S assignments and effects `module.register_inplace_cb_query_response = register`, `sock.close`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **observer.register** (line 60) `(callback: Any, env: Any, id: int) → bool`.
  Outputs `True`.
  S assignments and effects `registered['query_response'] = callback`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_upstream_response** (line 72) `(name: str='blocked.example.', qtype: int=shim.RR_TYPE_A, client: str=CLIENT, flags: int=NXDOMAIN_RECURSIVE, options: tuple[tuple[int, bytes], ...]=(EDE15_BLOCKED,)) → tuple[shim.module_qstate, shim.DnsMsg]`.
  Caller sites test_upstream_observer.py:108, test_upstream_observer.py:131, test_upstream_observer.py:140, test_upstream_observer.py:158.
  B/D switch on `options`.
  Outputs `(qstate, shim.DnsMsg(shim.query_info(name, qtype), flags, [], [], []))`.
  S assignments and effects `qstate.edns_opts_back_in_iter = [shim.EdnsOpt(code, data) for code, data in options]`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **_listen** (line 86) `(path: Path) → socket.socket`.
  Caller sites test_upstream_observer.py:107.
  Outputs `receiver`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_the_observer_registers_the_upstream_response_callback_and_nothing_else** (line 96) `(observer: Observer) → None`.
  Observable checks or exceptions `observer.module.init_standard(shim.MODULE_ID, shim.module_env()) is True`, `list(observer.registered) == ['query_response']`, `shim.callbacks == {}`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_the_observer_sends_the_raw_upstream_facts_in_one_datagram** (line 102) `(observer: Observer, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) → None`.
  Observable checks or exceptions `observer.registered['query_response'](qstate, response) is True`, `report == {'client': CLIENT, 'qname': 'Blocked.Example.', 'qtype': shim.RR_TYPE_AAAA, 'flags': NXDOMAIN_RECURSIVE, 'opts': [[15, EDE15_BLOCKED[1].hex()], [10, '0102']]}`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_resolution_goes_on_when_the_proxy_is_not_listening** (line 123) `(observer: Observer, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, listener: str) → None`.
  Fixture domain `pytest.mark.parametrize('listener', ['no socket file', 'stale socket file nobody listens on'])`.
  B/D switch on `listener != 'no socket file'`.
  Observable checks or exceptions `observer.registered['query_response'](*_upstream_response()) is True`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_response_the_observer_cannot_describe_resolves_on_and_says_so** (line 134) `(observer: Observer, monkeypatch: pytest.MonkeyPatch) → None`.
  Observable checks or exceptions `observer.registered['query_response'](qstate, response) is True`, `len(warned) == 1`, `'pfb_upstream_observer' in warned[0]`.
  S assignments and effects `qstate.qinfo = None`, `monkeypatch.setattr`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_the_observer_is_a_pass_through_in_unbounds_module_chain** (line 157) `(observer: Observer, event: int, state: int) → None`.
  Fixture domain `pytest.mark.parametrize(('event', 'state'), [(shim.MODULE_EVENT_NEW, shim.MODULE_WAIT_MODULE), (shim.MODULE_EVENT_PASS, shim.MODULE_WAIT_MODULE), (shim.MODULE_EVENT_MODDONE, shim.MODULE_FINISHED), (MODULE_EVENT_REPLY, shim.MODULE_ERROR)], ids=['new', 'pass', 'done', 'any-other-event'])`.
  Observable checks or exceptions `observer.module.operate(shim.MODULE_ID, event, qstate, None) is True`, `qstate.ext_state[shim.MODULE_ID] == state`, `(qstate.return_msg, qstate.return_rcode, qstate.no_cache_store) == before`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_the_observer_and_the_proxy_agree_on_the_socket_name** (line 165) `(observer: Observer) → None`.
  Observable checks or exceptions `observer.module.SOCKET == pfb_dns_proxy.OBSERVER_SOCKET`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **_report** (line 172) `(**overrides: Any) → bytes`.
  Caller sites test_upstream_observer.py:193, test_upstream_observer.py:211, test_upstream_observer.py:212, test_upstream_observer.py:218.
  Outputs `json.dumps({**fields, **overrides}).encode()`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_frontend** (line 183) `(booted: Booted) → pfb_dns_proxy.Frontend`.
  Caller sites test_upstream_observer.py:193, test_upstream_observer.py:210, test_upstream_observer.py:218, test_upstream_observer.py:223.
  Outputs `pfb_dns_proxy.Frontend(booted.module, ('127.0.0.1', 9), timeout=WATCHDOG)`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_upstream_blocks** (line 187) `(booted: Booted) → list[list[str]]`.
  Caller sites test_upstream_observer.py:194, test_upstream_observer.py:213, test_upstream_observer.py:219, test_upstream_observer.py:224.
  B/D switch on `booted.log`, `rows`, `name.endswith('dnsbl.log')`, `row[5] == 'Upstream_Block'`.
  Outputs `[row for row in rows if row[5] == 'Upstream_Block']`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **test_a_reported_upstream_block_is_logged_as_the_module_logs_one** (line 192) `(fwd_booted: Booted) → None`.
  Observable checks or exceptions `(row[0], row[2], row[3], row[4], row[5], row[6], row[7], row[8], row[9], row[10]) == ('DNSBL-python', 'blocked.example', CLIENT, 'Python', 'Upstream_Block', 'Upstream', 'EDE15 (Blocked)', 'Blocked by Quad9', '+', 'A')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_report_of_an_ordinary_response_logs_nothing** (line 209) `(fwd_booted: Booted) → None`.
  B/D switch on `_upstream_blocks(fwd_booted)`.
  Observable checks or exceptions `[row[2] for row in _upstream_blocks(fwd_booted)] == ['sentinel.example']`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_reported_block_is_not_logged_while_the_resolver_is_not_forwarding** (line 216) `(booted: Booted) → None`.
  Observable checks or exceptions `_upstream_blocks(booted) == []`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_report_without_a_client_is_logged_against_the_resolver** (line 222) `(fwd_booted: Booted) → None`.
  B/D switch on `_upstream_blocks(fwd_booted)`.
  Observable checks or exceptions `[row[3] for row in _upstream_blocks(fwd_booted)] == ['127.0.0.1']`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **_block_option_of_hex_size** (line 227) `(digits: int) → list[Any]`.
  Caller sites test_upstream_observer.py:283.
  Outputs `[15, (EDE15_BLOCKED[1] + b'a' * (digits // 2 - len(EDE15_BLOCKED[1]))).hex()]`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_block_with_options** (line 233) `(count: int) → bytes`.
  Caller sites test_upstream_observer.py:282.
  Outputs `_report(opts=[[15, EDE15_BLOCKED[1].hex()], *[[10, '0102']] * (count - 1)])`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_a_malformed_report_is_dropped_and_the_next_good_one_is_still_logged** (line 269) `(fwd_booted: Booted, datagram: bytes) → None`.
  Fixture domain `pytest.mark.parametrize('datagram', MALFORMED.values(), ids=MALFORMED.keys())`.
  Observable checks or exceptions `_upstream_blocks(fwd_booted) == []`, `len(_upstream_blocks(fwd_booted)) == 1`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_report_exactly_at_a_size_cap_is_still_logged** (line 287) `(fwd_booted: Booted, datagram: bytes) → None`.
  Fixture domain `pytest.mark.parametrize('datagram', [_block_with_options(pfb_dns_proxy.MAX_REPORT_OPTIONS), _report(opts=[_block_option_of_hex_size(pfb_dns_proxy.MAX_REPORT_OPTION_HEX)])], ids=['options at the cap', 'option data at the cap'])`.
  Observable checks or exceptions `len(_upstream_blocks(fwd_booted)) == 1`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_malformed_reports_are_warned_about_once_not_once_each** (line 293) `(fwd_booted: Booted, capfd: pytest.CaptureFixture[str]) → None`.
  B/D switch on `range(5)`, `capfd.readouterr().err.splitlines()`, `'malformed upstream report' in line`.
  Observable checks or exceptions `len(warnings) == 1`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **_row_logged** (line 303) `(booted: Booted, name: str) → list[list[str]]`.
  Caller sites test_upstream_observer.py:319, test_upstream_observer.py:354.
  B/D switch on `_upstream_blocks(booted)`.
  Outputs `_upstream_blocks(booted)`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **test_what_the_observer_sends_over_the_socket_is_logged_by_the_proxy** (line 309) `(fwd_booted: Booted, observer: Observer) → None`.
  Observable checks or exceptions `(row[2], row[3], row[7], row[8]) == ('sent.example', CLIENT, 'EDE15 (Blocked)', 'Blocked by Quad9')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_what_the_observer_sends_over_the_socket_is_logged_by_the_proxy.scenario** (line 312) `() → list[list[str]]`.
  Outputs `await _row_logged(fwd_booted, 'sent.example')`.
  Observable checks or exceptions `observer.registered['query_response'](qstate, response) is True`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_the_socket_is_private_to_its_owner_and_gone_when_the_proxy_stops** (line 327) `(tmp_path: Path, fwd_booted: Booted) → None`.
  Observable checks or exceptions `asyncio.run(scenario()) == 384`, `not path.exists()`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_the_socket_is_private_to_its_owner_and_gone_when_the_proxy_stops.scenario** (line 330) `() → int`.
  Outputs `stat.S_IMODE(path.stat().st_mode)`.
  Observable checks or exceptions `stat.S_ISSOCK(path.stat().st_mode)`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_stale_socket_file_from_a_previous_proxy_is_replaced** (line 343) `(tmp_path: Path, fwd_booted: Booted) → None`.
  B/D switch on `asyncio.run(scenario())`.
  Observable checks or exceptions `[row[2] for row in asyncio.run(scenario())] == ['after-restart.example']`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_stale_socket_file_from_a_previous_proxy_is_replaced.scenario** (line 348) `() → list[list[str]]`.
  Outputs `await _row_logged(fwd_booted, 'after-restart.example')`.
  S assignments and effects `sender.sendto`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_a_file_that_is_not_a_socket_is_never_removed** (line 361) `(tmp_path: Path, fwd_booted: Booted) → None`.
  Observable checks or exceptions `path.read_text(encoding='utf-8') == 'precious'`, `pytest.raises(OSError, match='not a socket')`.
  S assignments and effects `path.write_text`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_file_that_is_not_a_socket_is_never_removed.scenario** (line 365) `() → None`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **quiet_boot** (line 377) `(module_dir: Path, monkeypatch: pytest.MonkeyPatch) → None`.
  S assignments and effects `monkeypatch.setattr`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **quiet_boot.boot_without_log_files** (line 381) `(directory: str) → Any`.
  Outputs `module`.
  S assignments and effects `monkeypatch.setattr`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_serving** (line 391) `(module_dir: Path, during: Callable[[tuple[str, int]], Awaitable[T]]) → T`.
  Caller sites test_upstream_observer.py:421, test_upstream_observer.py:434.
  Outputs `asyncio.run(scenario())`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_serving.scenario** (line 397) `() → T`.
  B/D switch on `task.done()`, `not ready.done()`.
  Outputs `await during(ready.result()[0])`.
  Observable checks or exceptions `pytest.fail('STUCK: serve() was not ready in time')`.
  S assignments and effects `stop.set`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_the_proxy_listens_for_the_observer_in_the_module_dir_while_it_serves** (line 415) `(module_dir: Path, quiet_boot: None) → None`.
  Observable checks or exceptions `_serving(module_dir, during) is True`, `not (module_dir / pfb_dns_proxy.OBSERVER_SOCKET).exists()`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_the_proxy_listens_for_the_observer_in_the_module_dir_while_it_serves.during** (line 418) `(_server: tuple[str, int]) → bool`.
  Caller sites test_upstream_observer.py:407.
  Outputs `stat.S_ISSOCK((module_dir / pfb_dns_proxy.OBSERVER_SOCKET).stat().st_mode)`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_dns_is_served_without_upstream_block_logging_when_the_socket_cannot_be_made** (line 425) `(module_dir: Path, quiet_boot: None, capfd: pytest.CaptureFixture[str]) → None`.
  Observable checks or exceptions `len(_serving(module_dir, during)) == 1`, `'upstream-block detection is off' in capfd.readouterr().err`, `(module_dir / pfb_dns_proxy.OBSERVER_SOCKET).read_text(encoding='utf-8') == 'in the way'`.
  S assignments and effects `(module_dir / pfb_dns_proxy.OBSERVER_SOCKET).write_text`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_dns_is_served_without_upstream_block_logging_when_the_socket_cannot_be_made.during** (line 430) `(server: tuple[str, int]) → list[bytes]`.
  Caller sites test_upstream_observer.py:407.
  B/D switch on `dnswire.parse(reply).answers`.
  Outputs `[rr.rdata for rr in dnswire.parse(reply).answers]`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

### tests/dns_proxy/test_unbound_shim.py

Compared the shim interface with get_o_type, get_rep_ttl, get_details_reply and SafeSearch postprocessing. The tests construct qstate and signature ordering directly.

- **_names_pfb_unbound_expects_injected** (line 24) `() → list[str]`.
  Caller sites test_unbound_shim.py:57, test_unbound_shim.py:66.
  B/D switch on `isinstance(node, ast.If) and isinstance(node.test, ast.Name) and (node.test.id == 'TYPE_CHECKING')`, `isinstance(stmt, ast.ImportFrom) and stmt.module == 'unboundmodule'`, `ast.parse(PFB_UNBOUND.read_text(encoding='utf-8')).body`, `node.body`, `stmt.names`.
  Outputs `[alias.name for alias in stmt.names]`.
  Observable checks or exceptions `AssertionError('pfb_unbound.py no longer declares its injected names under TYPE_CHECKING')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **_load_stub** (line 34) `() → Any`.
  Caller sites test_unbound_shim.py:63.
  Outputs `module`.
  Observable checks or exceptions `spec is not None and spec.loader is not None`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **_clean_registry** (line 43) `() → Iterator[None]`.
  Fixture domain `pytest.fixture(autouse=True)`.
  Outputs `None`.
  S assignments and effects `shim.callbacks.clear`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_qstate** (line 49) `(name: str='blocked.example.', qtype: int=shim.RR_TYPE_A, ip: str='192.0.2.10') → Any`.
  Caller sites test_unbound_shim.py:113, test_unbound_shim.py:133, test_unbound_shim.py:147, test_unbound_shim.py:152.
  Outputs `shim.module_qstate(shim.query_info(name, qtype), ip, 40000, 256)`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_every_name_pfb_unbound_expects_is_provided** (line 56) `() → None`.
  B/D switch on `expected`, `not hasattr(shim, name)`, `name not in shim.__all__`.
  Observable checks or exceptions `[name for name in expected if not hasattr(shim, name)] == []`, `[name for name in expected if name not in shim.__all__] == []`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_constants_carry_the_values_of_the_repo_stub** (line 62) `() → None`.
  B/D switch on `_names_pfb_unbound_expects_injected()`, `isinstance(getattr(stub, name), int) and getattr(shim, name) != getattr(stub, name)`.
  Observable checks or exceptions `mismatched == {}`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_log_functions_write_to_the_real_stderr** (line 72) `(monkeypatch: pytest.MonkeyPatch) → None`.
  B/D switch on `lines[:1]`.
  Observable checks or exceptions `[('info' in line, 'alpha' in line) for line in lines[:1]] == [(True, True)]`, `('warn' in lines[1], 'beta' in lines[1]) == (True, True)`, `('error' in lines[2], 'gamma' in lines[2]) == (True, True)`.
  S assignments and effects `monkeypatch.setattr`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_register_inplace_callbacks_store_the_callable_per_kind** (line 84) `() → None`.
  Observable checks or exceptions `results == [True] * 5`, `shim.callbacks == {'reply': callback, 'reply_cache': callback, 'reply_local': callback, 'reply_servfail': callback, 'query_response': callback}`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_register_inplace_callbacks_store_the_callable_per_kind.callback** (line 85) `(*_args: Any, **_kwargs: Any) → bool`.
  Caller sites unbound_shim.py:353, unbound_shim.py:365.
  Outputs `True`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_retained** (line 106) `() → dict[str, int]`.
  Caller sites test_unbound_shim.py:114, test_unbound_shim.py:120.
  B/D switch on `vars(shim).items()`, `isinstance(value, list &#124; dict &#124; set)`.
  Outputs `{name: len(value) for name, value in vars(shim).items() if isinstance(value, list &#124; dict &#124; set)}`.
  B/D/U/S qualified by candidate 1 above. Other branches are delimited by the conditions and effects listed. E new test or helper with no predecessor.

- **test_the_cache_calls_are_no_ops_that_remember_nothing** (line 111) `() → None`.
  B/D switch on `range(1000)`.
  Observable checks or exceptions `results == {(True, None)}`, `_retained() == before`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_reply_callback_gets_the_client_address_in_repinfo** (line 123) `() → None`.
  Observable checks or exceptions `(seen['qinfo'], seen['rep'], seen['rcode']) == (qstate.qinfo, 'REP', 0)`, `(seen['kwargs']['repinfo'].addr, seen['kwargs']['repinfo'].port) == ('192.0.2.10', 40000)`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_reply_callback_gets_the_client_address_in_repinfo.callback** (line 126) `(qinfo: Any, qstate: Any, rep: Any, rcode: int, edns: Any, opts: Any, region: Any, **kwargs: Any) → bool`.
  Caller sites unbound_shim.py:353, unbound_shim.py:365.
  Outputs `True`.
  S assignments and effects `seen.update`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_a_raising_reply_callback_is_logged_not_propagated** (line 139) `(monkeypatch: pytest.MonkeyPatch) → None`.
  Observable checks or exceptions `'callback exploded' in captured.getvalue()`.
  S assignments and effects `monkeypatch.setattr`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_raising_reply_callback_is_logged_not_propagated.boom** (line 143) `(*_args: Any, **_kwargs: Any) → bool`.
  Observable checks or exceptions `RuntimeError('callback exploded')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_firing_a_kind_nobody_registered_is_a_no_op** (line 151) `() → None`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_query_response_callback_gets_the_qstate_and_the_response_as_pythonmod_passes_them** (line 155) `() → None`.
  Observable checks or exceptions `(seen['qstate'], seen['response'], seen['kwargs']) == (qstate, 'RESPONSE', {})`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_query_response_callback_gets_the_qstate_and_the_response_as_pythonmod_passes_them.callback** (line 158) `(qstate: Any, response: Any, **kwargs: Any) → bool`.
  Caller sites unbound_shim.py:353, unbound_shim.py:365.
  Outputs `True`.
  S assignments and effects `seen.update`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_a_raising_query_response_callback_is_logged_not_propagated** (line 168) `(monkeypatch: pytest.MonkeyPatch) → None`.
  Observable checks or exceptions `'callback exploded' in captured.getvalue()`.
  S assignments and effects `monkeypatch.setattr`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_raising_query_response_callback_is_logged_not_propagated.boom** (line 172) `(*_args: Any, **_kwargs: Any) → bool`.
  Observable checks or exceptions `RuntimeError('callback exploded')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_firing_query_response_with_nobody_registered_is_a_no_op** (line 180) `() → None`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_an_edns_option_reads_as_pythonmod_shows_it_to_the_module** (line 184) `() → None`.
  B/D switch on `qstate.edns_opts_back_in_iter`.
  Observable checks or exceptions `[(opt.code, bytes(opt.data)) for opt in qstate.edns_opts_back_in_iter] == [(15, b'\x00\x0fBlocked')]`.
  S assignments and effects `qstate.edns_opts_back_in_iter = [shim.EdnsOpt(15, b'\x00\x0fBlocked')]`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_query_info_exposes_what_the_module_reads** (line 194) `() → None`.
  Observable checks or exceptions `qinfo.qname_str == 'Sub.Blocked.Example.'`, `qinfo.qname_list == ['Sub', 'Blocked', 'Example', '']`, `qinfo.qname == b'\x03Sub\x07Blocked\x07Example\x00'`, `(qinfo.qtype, qinfo.qclass, qinfo.qtype_str, qinfo.qclass_str) == (28, 1, 'AAAA', 'IN')`, `shim.query_info('x.', 65280).qtype_str == 'TYPE65280'`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_qstate_exposes_client_address_through_the_mesh_reply_list** (line 203) `() → None`.
  Observable checks or exceptions `reply_list.query_reply.addr == '2001:db8::7'`, `reply_list.next is None`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_qstate_starts_unfinished_and_ext_state_is_indexable_per_module** (line 210) `() → None`.
  Observable checks or exceptions `(qstate.return_msg, qstate.return_rcode, qstate.no_cache_store) == (None, shim.RCODE_NOERROR, 0)`, `list(qstate.edns_opts_back_in_iter) == []`, `qstate.ext_state[0] == 0`, `(qstate.ext_state[0], qstate.ext_state[1]) == (shim.MODULE_WAIT_MODULE, 0)`.
  S assignments and effects `qstate.ext_state[0] = shim.MODULE_WAIT_MODULE`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_dnsmessage_builds_rrsets_in_unbounds_rr_data_layout** (line 222) `() → None`.
  Observable checks or exceptions `msg.set_return_msg(qstate) is True`, `qstate.return_msg is not old`, `(rep.an_numrrsets, rep.flags, rep.security, rep.ttl) == (1, 32896, shim.sec_status_unchecked, 3600)`, `rrset.rk.type_str == 'A'`, `(rrset.entry.data.count, rrset.entry.data.rrsig_count) == (1, 0)`, `rrset.entry.data.rr_data[0] == b'\x00\x04\n\n\n\x01'`, `qstate.return_msg.qinfo.qname_str == 'blocked.example.'`.
  S assignments and effects `msg.answer.append`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_rrsets_past_the_end_read_as_none_like_the_swig_wrapper** (line 238) `() → None`.
  Observable checks or exceptions `msg.set_return_msg(qstate) is True`, `(rep.an_numrrsets, rep.ns_numrrsets, rep.rrset_count) == (0, 1, 1)`, `rep.rrsets[0].rk.type_str == 'SOA'`, `rep.rrsets[1] is None`.
  S assignments and effects `msg.authority.append`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_dnsmessage_with_an_unencodable_rr_fails_without_touching_return_msg** (line 249) `() → None`.
  Observable checks or exceptions `msg.set_return_msg(qstate) is False`, `qstate.return_msg is None`.
  S assignments and effects `msg.answer.append`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_dnsmessage_aa_flag_marks_the_reply_authoritative** (line 257) `() → None`.
  Observable checks or exceptions `msg.set_return_msg(qstate) is True`, `(qstate.return_msg.rep.authoritative, qstate.return_msg.rep.flags & 1024) == (1, 1024)`.
  S assignments and effects `msg.answer.append`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_upstream_reply_becomes_return_msg_with_uncompressed_cname_rdata** (line 265) `() → None`.
  B/D switch on `rep.rrsets`.
  Observable checks or exceptions `(rep.an_numrrsets, rep.ns_numrrsets, rep.ar_numrrsets) == (2, 0, 0)`, `[rrset.rk.type_str for rrset in rep.rrsets] == ['CNAME', 'A']`, `rep.rrsets[0].entry.data.rr_data[0] == b'\x00\x11\x07blocked\x07example\x00'`, `msg.qinfo.qname_str == 'alias.example.'`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_upstream_edns_is_removed_from_the_message_like_createresponse_does** (line 288) `() → None`.
  Observable checks or exceptions `(msg.additional, msg.rep.ar_numrrsets) == ([], 0)`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_rrsig_is_attached_to_the_rrset_it_covers** (line 294) `() → None`.
  Observable checks or exceptions `rep.an_numrrsets == 2`, `(data.count, data.rrsig_count, len(data.rr_data)) == (1, 1, 2)`, `rep.rrsets[1].entry.data.rrsig_count == 0`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_replacement_message_keeps_the_sections_the_proxy_will_encode** (line 306) `() → None`.
  B/D switch on `qstate.return_msg.answer`.
  Observable checks or exceptions `msg.set_return_msg(qstate)`, `[rr.rdata for rr in qstate.return_msg.answer] == [bytes([10, 10, 10, 1])]`, `qstate.return_msg.authority == [] and qstate.return_msg.additional == []`.
  S assignments and effects `msg.answer.append`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_install_injects_names_before_import_and_uninstall_restores** (line 318) `(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) → None`.
  Observable checks or exceptions `module.SEEN == (True, 6, 1)`, `module.CWD == str(tmp_path)`, `sys.modules['pfb_unbound'] is module`, `getattr(builtins, 'log_info') is shim.log_info`, `getattr(builtins, 'PKT_AD') == 64`, `getattr(builtins, 'log_info') is previous`, `not hasattr(builtins, 'PKT_AD')`, `sys.modules.get('pfb_unbound') is not module`.
  S assignments and effects `(tmp_path / 'pfb_unbound.py').write_text`, `monkeypatch.setattr`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_install_failure_leaves_nothing_behind** (line 346) `(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) → None`.
  Observable checks or exceptions `not hasattr(builtins, 'MODULE_FINISHED')`, `str(tmp_path) not in sys.path`, `pytest.raises(RuntimeError, match='boom')`.
  S assignments and effects `(tmp_path / 'pfb_unbound.py').write_text`, `monkeypatch.setattr`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

### tests/dns_proxy/test_unbound_clause_shape.py

Compared the filtered socket census, its two callers and the generated server clause at pfblockerng.inc:12490.

- **_our_clause** (line 51) `() → str`.
  Caller sites test_unbound_clause_shape.py:114, test_unbound_clause_shape.py:130.
  B/D switch on `literals`.
  Outputs `''.join((ast.literal_eval(literal) for literal in literals))`.
  Observable checks or exceptions `declaration`, `literals`.
  S assignments and effects `''.join`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **_sockets** (line 61) `(container: str) → set[tuple[str, str, int]]`.
  Caller sites test_unbound_clause_shape.py:122, test_unbound_clause_shape.py:131.
  B/D switch on `address == loopback and (proto == 'udp' or fields[3] == LISTEN)`, `(('tcp', 'tcp', LOOPBACK_V4, '127.0.0.1'), ('udp', 'udp', LOOPBACK_V4, '127.0.0.1'), ('tcp6', 'tcp', LOOPBACK_V6, '::1'), ('udp6', 'udp', LOOPBACK_V6, '::1'))`, `text.splitlines()[1:]`.
  Outputs `found`.
  S assignments and effects `found.add`.
  B/D/U/S qualified by candidate 2 above. Other branches are delimited by the conditions and effects listed. E new test or helper with no predecessor.

- **_unbound** (line 80) `(conf_dir: Path) → Iterator[str]`.
  Caller sites test_unbound_clause_shape.py:121, test_unbound_clause_shape.py:130.
  B/D switch on `probe.returncode != 0`, `_docker('image', 'inspect', IMAGE).returncode != 0`, `build.returncode != 0`, `run.returncode != 0`.
  Outputs `name`.
  Observable checks or exceptions `check.returncode == 0`, `pytest.fail(f'docker daemon unreachable (this must fail, not skip): {probe.stderr.strip()}')`, `pytest.fail(f'cannot build the Unbound test image:\n{build.stdout}\n{build.stderr}')`, `pytest.fail(f'cannot start Unbound: {run.stderr}')`.
  S assignments and effects `tail.close`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **_conf_dir** (line 108) `(tmp_path: Path, text: str) → Path`.
  Caller sites test_unbound_clause_shape.py:121, test_unbound_clause_shape.py:130.
  Outputs `tmp_path`.
  S assignments and effects `(tmp_path / 'unbound.conf').write_text`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_clause_text_is_the_one_the_php_move_pins** (line 113) `() → None`.
  Observable checks or exceptions `clause.startswith('server:\n# pfBlockerNG DNS proxy\nport: 5354\n')`, `clause.endswith('# end pfBlockerNG DNS proxy')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_without_our_clause_unbound_holds_loopback_53** (line 119) `(tmp_path: Path) → None`.
  Observable checks or exceptions `{('tcp', '127.0.0.1', 53), ('udp', '127.0.0.1', 53), ('tcp', '::1', 53), ('udp', '::1', 53)} <= sockets`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_with_our_clause_unbound_holds_only_loopback_5353_and_5354** (line 128) `(tmp_path: Path) → None`.
  B/D switch on `('tcp', 'udp')`, `('127.0.0.1', '::1')`, `(5353, 5354)`.
  Observable checks or exceptions `sockets == expected`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

### tests/dns_proxy/test_safesearch.py

Compared both MODDONE calls and _ss_answer_has_address. The fixtures cover missing addresses, baked addresses and repeated restarts. They omit TC and large local answers.

- **TargetTroubles.answer** (line 67) `(self, wire: bytes) → bytes`.
  Caller sites test_safesearch.py:68, test_safesearch.py:78, test_safesearch.py:186, test_no_module.py:115.
  B/D switch on `query.questions[0].name == 'servfail-target.example.'`.
  Outputs `dnswire.encode(dnswire.Message(query.id, dnswire.QR &#124; dnswire.RA &#124; 2, query.questions))`, `reply`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **TargetTroubles.__call__** (line 74) `(self, wire: bytes) → bytes &#124; None`.
  B/D switch on `dnswire.parse(wire).questions[0].name == 'silent-target.example.'`.
  Outputs `None`, `self.answer(wire)`.
  S assignments and effects `self.queries.append`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **cache_calls** (line 82) `(ss_booted: Booted) → list[tuple[Any, ...]]`.
  Outputs `calls`.
  S assignments and effects `builtins.storeQueryInCache = store`, `builtins.invalidateQueryInCache = invalidate`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **cache_calls.store** (line 88) `(qstate: Any, qinfo: Any, msgrep: Any, is_referral: int) → bool`.
  Outputs `True`.
  S assignments and effects `calls.append`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **cache_calls.invalidate** (line 92) `(qstate: Any, qinfo: Any) → None`.
  S assignments and effects `calls.append`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_resolve** (line 100) `(booted: Booted, wire: bytes, forward: Any, client: str=CLIENT) → dnswire.Message`.
  Caller sites test_safesearch.py:123, test_safesearch.py:137, test_safesearch.py:149, test_safesearch.py:159.
  Outputs `dnswire.parse(asyncio.run(frontend.resolve(wire, client, forward)) or b'')`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_answers** (line 105) `(reply: dnswire.Message) → list[tuple[str, int, bytes]]`.
  Caller sites test_safesearch.py:130, test_safesearch.py:138, test_safesearch.py:193, test_safesearch.py:209.
  B/D switch on `reply.answers`.
  Outputs `[(rr.name, rr.rtype, rr.rdata) for rr in reply.answers]`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **_asked** (line 109) `(unbound: FakeUnbound) → list[tuple[str, int]]`.
  Caller sites test_safesearch.py:131, test_safesearch.py:187, test_safesearch.py:210, test_safesearch.py:246.
  B/D switch on `unbound.queries`, `dnswire.parse(wire).questions`.
  Outputs `[(q.name, q.qtype) for wire in unbound.queries for q in dnswire.parse(wire).questions]`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **test_cname_is_chased_and_the_client_gets_the_cname_plus_the_targets_address** (line 119) `(ss_booted: Booted, cache_calls: list[tuple[Any, ...]], qtype: int, address: bytes) → None`.
  Fixture domain `pytest.mark.parametrize(('qtype', 'address'), [(dnswire.TYPE_A, TARGET_A), (dnswire.TYPE_AAAA, TARGET_AAAA)], ids=['A', 'AAAA'])`.
  B/D switch on `reply.questions`.
  Observable checks or exceptions `(reply.id, reply.rcode, reply.flags & (dnswire.QR &#124; dnswire.RA &#124; dnswire.RD)) == (48879, 0, dnswire.QR &#124; dnswire.RA &#124; dnswire.RD)`, `[(q.name, q.qtype) for q in reply.questions] == [(DUCK, qtype)]`, `_answers(reply) == [CNAME_TO_TARGET, (TARGET, qtype, address)]`, `_asked(unbound) == [(DUCK, qtype), (TARGET, qtype)]`, `cache_calls == [('invalidate', DUCK), ('store', DUCK, 1), ('invalidate', DUCK), ('store', DUCK, 0)]`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_the_www_variant_of_a_safesearch_name_is_redirected_too** (line 136) `(ss_booted: Booted) → None`.
  Observable checks or exceptions `_answers(reply) == [('www.duck.example.', dnswire.TYPE_CNAME, dnswire.encode_name(TARGET)), (TARGET, 1, TARGET_A)]`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_the_first_upstream_query_is_the_clients_own_bytes_and_the_chase_is_a_fresh_recursive_one** (line 144) `(ss_booted: Booted) → None`.
  B/D switch on `chase.questions`, `chase.additional`.
  Observable checks or exceptions `unbound.queries[0] == client_wire`, `(chase.flags & ~dnswire.RD, chase.flags & dnswire.RD) == (0, dnswire.RD)`, `[(q.name, q.qtype, q.qclass) for q in chase.questions] == [(TARGET, dnswire.TYPE_A, dnswire.CLASS_IN)]`, `[rr.rtype for rr in chase.additional] == [dnswire.TYPE_OPT]`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_the_chase_has_no_edns_when_the_client_has_none** (line 157) `(ss_booted: Booted) → None`.
  Observable checks or exceptions `dnswire.parse(unbound.queries[1]).additional == []`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **_dnssec_ok_bits** (line 163) `(wire: bytes) → list[bool]`.
  Caller sites test_safesearch.py:178, test_safesearch.py:179.
  B/D switch on `dnswire.parse(wire).additional`, `rr.rtype == dnswire.TYPE_OPT`.
  Outputs `[bool(rr.ttl & 32768) for rr in dnswire.parse(wire).additional if rr.rtype == dnswire.TYPE_OPT]`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **test_the_chase_carries_the_clients_dnssec_ok_bit_or_no_opt_at_all** (line 173) `(ss_booted: Booted, client_edns: bool, client_do: bool, chase: list[bool]) → None`.
  Fixture domain `pytest.mark.parametrize(('client_edns', 'client_do', 'chase'), [(True, True, [True]), (True, False, [False]), (False, False, [])], ids=['do-1', 'do-0', 'no-opt'])`.
  B/D switch on `client_edns`.
  Observable checks or exceptions `_dnssec_ok_bits(unbound.queries[0]) == ([client_do] if client_edns else [])`, `_dnssec_ok_bits(unbound.queries[1]) == chase`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_other_query_types_for_a_safesearch_name_are_relayed_untouched** (line 182) `(ss_booted: Booted) → None`.
  Observable checks or exceptions `reply == dnswire.parse(FakeUnbound(ZONE).answer(wire))`, `_asked(unbound) == [(DUCK, dnswire.TYPE_TXT)]`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_target_the_dnsbl_blocks_gets_the_block_answer_for_the_safesearch_name** (line 190) `(ss_booted: Booted) → None`.
  Observable checks or exceptions `_answers(reply) == [('trap.example.', dnswire.TYPE_A, VIP4)]`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_chase_without_an_address_gets_the_baked_address** (line 200) `(ss_booted: Booted, name: str) → None`.
  Fixture domain `pytest.mark.parametrize('name', ['nodata.example.', 'nx.example.', 'servfail.example.', 'silent.example.'])`.
  Observable checks or exceptions `(reply.rcode, _answers(reply)) == (0, [(name, dnswire.TYPE_A, ipaddress.IPv4Address(baked).packed)])`, `len(_asked(unbound)) == 2`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_aaaa_without_an_address_gets_the_baked_v6** (line 213) `(ss_booted: Booted) → None`.
  Observable checks or exceptions `_answers(reply) == [('nodata.example.', dnswire.TYPE_AAAA, ipaddress.IPv6Address('2001:db8::8').packed)]`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_no_chased_address_and_no_baked_address_leaves_the_client_the_lone_cname** (line 218) `(ss_booted: Booted) → None`.
  Observable checks or exceptions `(reply.rcode, _answers(reply)) == (0, [('nobaked.example.', dnswire.TYPE_CNAME, dnswire.encode_name('nodata-target.example.'))])`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_module_that_keeps_asking_for_restarts_gets_one_chase_then_servfail** (line 230) `(ss_booted: Booted, monkeypatch: pytest.MonkeyPatch) → None`.
  Observable checks or exceptions `_resolve(ss_booted, build_query(DUCK), unbound).rcode == 2`, `_asked(unbound) == [(DUCK, dnswire.TYPE_A), (TARGET, dnswire.TYPE_A)]`.
  S assignments and effects `monkeypatch.setattr`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_module_that_keeps_asking_for_restarts_gets_one_chase_then_servfail.restart_forever** (line 233) `(id: int, event: int, qstate: Any, qdata: Any) → bool`.
  B/D switch on `event == shim.MODULE_EVENT_NEW`.
  Outputs `True`.
  S assignments and effects `qstate.ext_state[id] = shim.MODULE_WAIT_MODULE`, `qstate.ext_state[id] = shim.MODULE_RESTART_NEXT`, `planted.answer.append`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **test_a_restart_with_nothing_planted_is_servfail_without_a_chase** (line 250) `(ss_booted: Booted, monkeypatch: pytest.MonkeyPatch, name: str) → None`.
  Fixture domain `pytest.mark.parametrize('name', [DUCK, 'chain.example.'], ids=['address-answer', 'unrelated-cname-chain'])`.
  Observable checks or exceptions `_resolve(ss_booted, build_query(name), unbound).rcode == 2`, `_asked(unbound) == [(name, dnswire.TYPE_A)]`.
  S assignments and effects `monkeypatch.setattr`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_restart_with_nothing_planted_is_servfail_without_a_chase.restart** (line 253) `(id: int, event: int, qstate: Any, qdata: Any) → bool`.
  B/D switch on `event == shim.MODULE_EVENT_NEW`.
  Outputs `True`.
  S assignments and effects `qstate.ext_state[id] = shim.MODULE_WAIT_MODULE if event == shim.MODULE_EVENT_NEW else shim.MODULE_RESTART_NEXT`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **test_the_chase_reaches_unbound_behind_the_same_proxyv2_header_as_the_clients_query** (line 266) `(ss_booted: Booted) → None`.
  B/D switch on `(udp, tcp)`.
  Observable checks or exceptions `_answers(dnswire.parse(reply)) == [CNAME_TO_TARGET, (TARGET, dnswire.TYPE_A, TARGET_A)]`, `udp_headers == [udp_header, udp_header]`, `tcp_headers == [proxyv2.header(tcp_client, server, tcp=True)]`, `asked == [(DUCK, 1), (TARGET, 1)] * 2`, `struct.unpack('!H', udp[:2])[0] == 4660`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_the_chase_reaches_unbound_behind_the_same_proxyv2_header_as_the_clients_query.scenario** (line 267) `() → tuple[Any, ...]`.
  Outputs `(server, udp, udp_client, udp_headers, tcp, tcp_client, list(upstream.headers), _asked(unbound))`.
  S assignments and effects `upstream.headers.clear`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

### tests/dns_proxy/test_proxyv2.py

Fixed octet strings check the independent wire format against header. The caller normalizes mapped addresses and supplies kernel port integers.

- **test_signature_constant** (line 17) `() → None`.
  Observable checks or exceptions `proxyv2.SIGNATURE == SIGNATURE`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_ipv4_udp** (line 21) `() → None`.
  Observable checks or exceptions `proxyv2.header(('192.0.2.10', 54321), ('192.0.2.1', 53), tcp=False) == IPV4_UDP`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_ipv4_tcp** (line 25) `() → None`.
  Observable checks or exceptions `proxyv2.header(('203.0.113.5', 40000), ('198.51.100.1', 53), tcp=True) == IPV4_TCP`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_ipv6_udp** (line 29) `() → None`.
  Observable checks or exceptions `proxyv2.header(('2001:db8::1', 5353), ('2001:db8::53', 53), tcp=False) == IPV6_UDP`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_ipv6_tcp** (line 33) `() → None`.
  Observable checks or exceptions `proxyv2.header(('2001:db8::1', 40000), ('2001:db8::53', 53), tcp=True) == IPV6_TCP`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_length_field_counts_everything_after_the_fixed_16_bytes** (line 37) `() → None`.
  B/D switch on `(IPV4_UDP, IPV6_TCP)`.
  Observable checks or exceptions `int.from_bytes(header[14:16], 'big') == len(header) - 16`, `proxyv2.header(('192.0.2.10', 1), ('192.0.2.1', 53), tcp=False)[14:16] == b'\x00\x0c'`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_mixed_address_families_are_rejected** (line 43) `() → None`.
  Observable checks or exceptions `pytest.raises(ValueError, match='family')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_non_address_host_is_rejected** (line 48) `() → None`.
  Observable checks or exceptions `pytest.raises(ValueError)`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

### tests/dns_proxy/test_privilege_drop.py

Compared the CLI user path, startup event spies and Linux /proc assertions with lookup_user and drop_privileges. The actual FreeBSD service invokes --user unbound.

- **test_user_defaults_to_no_drop** (line 39) `() → None`.
  Observable checks or exceptions `pfb_dns_proxy.parse_args([]).user is None`, `pfb_dns_proxy.parse_args(['--user', 'unbound']).user == 'unbound'`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one** (line 48) `(no_module: bool, module_dir: Path, tmp_path: Path, certificate: tuple[bytes, bytes], monkeypatch: pytest.MonkeyPatch) → None`.
  Fixture domain `pytest.mark.parametrize('no_module', [False, True], ids=['with-module', 'no-module'])`.
  B/D switch on `no_module`.
  Observable checks or exceptions `events == [('tls-context',), ('bind', '127.0.0.1'), ('bind', '127.0.0.1'), ('setgroups', []), ('setgid', root.pw_gid), ('setuid', root.pw_uid), *([] if no_module else [('boot',)])]`.
  S assignments and effects `config.write_text`, `monkeypatch.setattr`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.spy** (line 62) `(name: str, real: Callable[..., Any]) → Callable[..., Any]`.
  Caller sites test_privilege_drop.py:82, test_privilege_drop.py:83.
  Outputs `wrapper`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.spy.wrapper** (line 63) `(*args: Any, **kwargs: Any) → Any`.
  B/D switch on `name == 'bind'`.
  Outputs `real(*args, **kwargs)`.
  S assignments and effects `events.append`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.record** (line 69) `(name: str) → Callable[[Any], None]`.
  Caller sites test_privilege_drop.py:85, test_privilege_drop.py:86, test_privilege_drop.py:87.
  Outputs `lambda value: events.append((name, value))`.
  S assignments and effects `events.append`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.boot_without_log_files** (line 74) `(directory: str) → Any`.
  Outputs `module`.
  S assignments and effects `events.append`, `monkeypatch.setattr`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.scenario** (line 89) `() → None`.
  B/D switch on `no_module`.
  S assignments and effects `stop.set`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **test_an_unknown_or_empty_user_exits_1_before_anything_is_bound** (line 121) `(name: str, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) → None`.
  Fixture domain `pytest.mark.parametrize('name', [NO_SUCH_USER, ''], ids=['unknown', 'empty'])`.
  Observable checks or exceptions `pfb_dns_proxy.main(['--user', name, '--listen', '127.0.0.1', '--port', '0']) == 1`, `capsys.readouterr().err == f'pfb_dns_proxy: unknown user {name!r}\n'`, `pytest.fail('nothing may be bound')`, `pytest.fail('the module must not boot')`.
  S assignments and effects `monkeypatch.setattr`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_an_unknown_or_empty_user_makes_the_real_process_exit_1** (line 131) `(tmp_path: Path, name: str) → None`.
  Fixture domain `pytest.mark.parametrize('name', [NO_SUCH_USER, ''], ids=['unknown', 'empty'])`.
  Observable checks or exceptions `(run.returncode, run.stdout, run.stderr) == (1, '', f'pfb_dns_proxy: unknown user {name!r}\n')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_drop_the_os_refuses_exits_1_with_a_message_before_the_module_boots** (line 144) `(failing: str, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) → None`.
  Fixture domain `pytest.mark.parametrize('failing', ['setgroups', 'setgid', 'setuid'])`.
  B/D switch on `name == failing`, `('setgroups', 'setgid', 'setuid')`.
  Observable checks or exceptions `pfb_dns_proxy.main(['--user', 'root', '--listen', '127.0.0.1', '--port', '0']) == 1`, `err == "pfb_dns_proxy: cannot switch to user 'root': [Errno 1] Operation not permitted\n"`, `pytest.fail('the module must not boot')`.
  S assignments and effects `monkeypatch.setattr`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_drop_the_os_refuses_exits_1_with_a_message_before_the_module_boots.refuse** (line 147) `(*_args: Any) → None`.
  Observable checks or exceptions `PermissionError(errno.EPERM, 'Operation not permitted')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **_interpreter_for** (line 161) `(user: str) → str`.
  Caller sites test_privilege_drop.py:210, test_privilege_drop.py:262.
  B/D switch on `probe.returncode == 0`, `filter(None, candidates)`, `OSError`.
  Outputs `candidate`.
  Observable checks or exceptions `pytest.fail(f'no Python interpreter that user {user!r} can run was found among {list(candidates)}')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **_module_dir_for_any_user** (line 180) `() → Path`.
  Caller sites test_privilege_drop.py:211.
  B/D switch on `('pfb_unbound.py', 'pfb_dnsbl_regex_rules.py')`.
  Outputs `directory`.
  S assignments and effects `shutil.copyfile`, `(directory / 'pfb_py_raw' / 'feed.txt').write_text`, `(directory / 'pfb_py_sources.json').write_text`, `(directory / 'pfb_unbound.ini').write_text`.
  B/D/U/S qualified by candidate 3 above. Other branches are delimited by the conditions and effects listed. E new test or helper with no predecessor.

- **_status_ids** (line 196) `(pid: int) → dict[str, list[int]]`.
  Caller sites test_privilege_drop.py:232, test_privilege_drop.py:264.
  B/D switch on `key in ('Uid', 'Gid', 'Groups')`, `Path(f'/proc/{pid}/status').read_text(encoding='utf-8').splitlines()`, `value.split()`.
  Outputs `fields`.
  S assignments and effects `fields[key] = [int(number) for number in value.split()]`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **test_the_real_process_serves_as_the_named_user_and_its_files_belong_to_that_user** (line 208) `(user: str) → None`.
  Fixture domain `pytest.mark.parametrize('user', ['nobody', 'root'])`.
  B/D switch on `(match := re.search('listening on 127\\.0\\.0\\.1:(\\d+)', line))`, `child.poll() is None`, `child.stderr is not None`, `child.stderr`, `reply.answers`.
  Observable checks or exceptions `child.stderr is not None`, `port is not None`, `[rr.rdata for rr in reply.answers] == [bytes(4)]`, `ids == {'Uid': [account.pw_uid] * 4, 'Gid': [account.pw_gid] * 4, 'Groups': []}`, `(created, provided) == (account.pw_uid, 0)`, `status == 0`.
  S assignments and effects `watchdog.start`, `seen.append`, `''.join`, `client.sendto`, `watchdog.cancel`, `child.stderr.close`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir** (line 256) `(user: str, tmp_path: Path) → None`.
  Fixture domain `pytest.mark.parametrize('user', ['nobody', 'root'])`.
  Observable checks or exceptions `ids == {'Uid': [account.pw_uid] * 4, 'Gid': [account.pw_gid] * 4, 'Groups': []}`, `reply.rcode == 2`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

### tests/dns_proxy/test_no_module.py

Compared no-module resolve, serve and the shared listener implementation. Its raw-response test deliberately admits arbitrary reply bytes.

- **_resolve** (line 53) `(module: Any, wire: bytes, forward: Any) → bytes &#124; None`.
  Caller sites test_safesearch.py:123, test_safesearch.py:137, test_safesearch.py:149, test_safesearch.py:159.
  Outputs `asyncio.run(frontend.resolve(wire, CLIENT, forward))`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_framed** (line 58) `(wire: bytes) → bytes`.
  Caller sites test_no_module.py:183, test_connection_limits.py:89, test_connection_limits.py:164.
  Outputs `struct.pack('!H', len(wire)) + wire`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_Collector.__init__** (line 63) `(self) → None`.
  S assignments and effects `self.replies: list[bytes] = []`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_Collector.datagram_received** (line 66) `(self, data: bytes, addr: Any) → None`.
  S assignments and effects `self.replies.append`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_a_query_the_module_would_answer_itself_goes_to_unbound_untouched_without_a_module** (line 74) `(booted: Booted, wire: bytes) → None`.
  Fixture domain `pytest.mark.parametrize('wire', MODULE_ANSWERED)`.
  Observable checks or exceptions `asked.queries == []`, `_resolve(None, wire, forward) == b'not even a DNS message'`, `seen == [wire]`, `list(booted.log) == logged`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_query_the_module_would_answer_itself_goes_to_unbound_untouched_without_a_module.forward** (line 84) `(sent: bytes) → bytes`.
  Outputs `b'not even a DNS message'`.
  S assignments and effects `seen.append`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_unbound_not_answering_is_a_servfail_for_the_query_with_one_warning_naming_it** (line 93) `(capfd: pytest.CaptureFixture[str]) → None`.
  Observable checks or exceptions `(reply.id, reply.rcode, reply.questions) == (2827, 2, dnswire.parse(query).questions)`, `capfd.readouterr().err == 'pfb_dns_proxy warning: no reply from Unbound for allowed.example. A\n'`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_unbound_not_answering_is_a_servfail_for_the_query_with_one_warning_naming_it.silent** (line 96) `(_wire: bytes) → None`.
  Outputs `None`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_a_query_without_a_question_gets_formerr_and_never_reaches_unbound** (line 105) `() → None`.
  Observable checks or exceptions `(reply.id, reply.rcode, reply.flags & dnswire.QR) == (16962, 1, dnswire.QR)`, `asked.queries == []`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_response_packet_is_dropped_and_never_reaches_unbound** (line 113) `() → None`.
  Observable checks or exceptions `_resolve(None, response, asked) is None`, `asked.queries == []`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_udp_and_tcp_forward_a_listed_name_with_the_real_client_in_the_proxyv2_header** (line 123) `() → None`.
  B/D switch on `dnswire.parse(out.udp).answers`.
  Observable checks or exceptions `(out.udp, out.tcp) == (expected, expected)`, `[(rr.rtype, rr.rdata) for rr in dnswire.parse(out.udp).answers] == [(dnswire.TYPE_A, BLOCKED_ADDRESS)]`, `out.headers == [proxyv2.header(out.udp_client, out.server, tcp=False), proxyv2.header(out.tcp_client, out.server, tcp=True)]`, `(out.udp_client[0], out.tcp_client[0]) == ('127.0.0.5', '127.0.0.6')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_udp_and_tcp_forward_a_listed_name_with_the_real_client_in_the_proxyv2_header.scenario** (line 126) `() → SimpleNamespace`.
  Outputs `out`.
  S assignments and effects `out.udp, out.udp_client = await udp_exchange(server, query, source='127.0.0.5')`, `out.tcp, out.tcp_client = await tcp_exchange(server, query, source='127.0.0.6')`, `out.headers = list(upstream.headers)`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_dot_forwards_a_listed_name_with_the_tls_client_in_the_proxyv2_header** (line 150) `(tmp_path: Path, certificate: tuple[bytes, bytes]) → None`.
  Observable checks or exceptions `reply == FakeUnbound(ZONE).answer(query)`, `headers == [proxyv2.header(client, server, tcp=True)]`, `client[0] == '127.0.0.7'`.
  S assignments and effects `trust.write_bytes`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_dot_forwards_a_listed_name_with_the_tls_client_in_the_proxyv2_header.scenario** (line 159) `() → tuple[bytes, tuple[str, int], tuple[str, int], list[bytes]]`.
  Outputs `(reply, client, server, list(upstream.headers))`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_tcp_clients_over_the_cap_are_closed_unread_without_a_module** (line 175) `() → None`.
  Observable checks or exceptions `asyncio.run(scenario()) == (b'', 1)`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_tcp_clients_over_the_cap_are_closed_unread_without_a_module.scenario** (line 176) `() → tuple[bytes, int]`.
  B/D switch on `extra is not None`, `ConnectionError`.
  Outputs `(sent, len(upstream.headers))`.
  S assignments and effects `writer.write`, `writer.close`, `extra.close`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **test_udp_queries_over_the_in_flight_cap_are_dropped_without_a_module** (line 200) `(monkeypatch: pytest.MonkeyPatch) → None`.
  Observable checks or exceptions `asyncio.run(scenario()) == (1, [])`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_udp_queries_over_the_in_flight_cap_are_dropped_without_a_module.scenario** (line 201) `() → tuple[int, list[bytes]]`.
  Outputs `(frontend.udp_inflight, collector.replies)`.
  S assignments and effects `monkeypatch.setattr`, `dropped.set`, `transport.sendto`, `transport.close`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_no_module_is_off_unless_asked_for** (line 226) `() → None`.
  Observable checks or exceptions `pfb_dns_proxy.parse_args([]).no_module is False`, `pfb_dns_proxy.parse_args(['--no-module']).no_module is True`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **boots** (line 232) `(module_dir: Path, monkeypatch: pytest.MonkeyPatch) → list[str]`.
  Outputs `booted_from`.
  S assignments and effects `monkeypatch.setattr`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **boots.boot_without_log_files** (line 237) `(directory: str) → Any`.
  Outputs `module`.
  S assignments and effects `booted_from.append`, `monkeypatch.setattr`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_serve_and_ask** (line 249) `(argv: list[str], wire: bytes) → tuple[bytes, bool, int]`.
  Caller sites test_no_module.py:292, test_no_module.py:305.
  Outputs `asyncio.run(scenario())`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_serve_and_ask.scenario** (line 253) `() → tuple[bytes, bool, int]`.
  B/D switch on `task.done()`, `not ready.done()`.
  Outputs `(reply, os.path.lexists(pfb_dns_proxy.OBSERVER_SOCKET), len(upstream.headers))`.
  Observable checks or exceptions `pytest.fail('STUCK: serve() was not ready in time')`.
  S assignments and effects `args.upstream = f'127.0.0.1:{upstream.port}'`, `stop.set`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_the_module_boots_and_the_observer_socket_exists_only_with_a_module** (line 283) `(extra: list[str], booted_from_module_dir: bool, observer: bool, forwarded: int, answer: bytes, module_dir: Path, boots: list[str]) → None`.
  Fixture domain `pytest.mark.parametrize(('extra', 'booted_from_module_dir', 'observer', 'forwarded', 'answer'), [pytest.param([], True, True, 0, VIP4, id='with-module'), pytest.param(['--no-module'], False, False, 1, BLOCKED_ADDRESS, id='no-module')])`.
  B/D switch on `booted_from_module_dir`, `dnswire.parse(reply).answers`.
  Observable checks or exceptions `boots == ([str(module_dir)] if booted_from_module_dir else [])`, `(observed, asked, [rr.rdata for rr in dnswire.parse(reply).answers]) == (observer, forwarded, [answer])`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_serve_starts_and_forwards_with_no_pfb_unbound_py_in_the_module_dir** (line 298) `(where: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) → None`.
  Fixture domain `pytest.mark.parametrize('where', ['empty', 'missing'])`.
  B/D switch on `where == 'empty'`, `dnswire.parse(reply).answers`.
  Observable checks or exceptions `[rr.rdata for rr in dnswire.parse(reply).answers] == [BLOCKED_ADDRESS]`, `(observer, forwarded) == (False, 1)`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_the_real_process_starts_with_no_module_dir_forwards_and_stops_cleanly_on_sigterm** (line 310) `(tmp_path: Path) → None`.
  Observable checks or exceptions `not (tmp_path / pfb_dns_proxy.OBSERVER_SOCKET).exists()`, `(reply.id, reply.rcode) == (13589, 2)`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

### tests/dns_proxy/test_listen_errors.py

Compared bind_all, per-address rollback and _dot_setup. The failure cases returning DotConfigError do not exercise all file or decoding exceptions.

- **busy_port** (line 38) `() → Iterator[int]`.
  Outputs `occupant.getsockname()[1]`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **no_boot** (line 45) `(monkeypatch: pytest.MonkeyPatch) → None`.
  Observable checks or exceptions `pytest.fail('the module must not boot')`.
  S assignments and effects `monkeypatch.setattr`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **quiet_boot** (line 51) `(module_dir: Path, monkeypatch: pytest.MonkeyPatch) → None`.
  S assignments and effects `monkeypatch.setattr`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **quiet_boot.boot_without_log_files** (line 55) `(directory: str) → Any`.
  Outputs `module`.
  S assignments and effects `monkeypatch.setattr`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_serve** (line 65) `(argv: list[str]) → tuple[list[tuple[str, int]], list[bytes]]`.
  Caller sites test_listen_errors.py:117, test_listen_errors.py:131, test_listen_errors.py:149, test_listen_errors.py:168.
  Outputs `asyncio.run(scenario())`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_serve.scenario** (line 69) `() → tuple[list[tuple[str, int]], list[bytes]]`.
  B/D switch on `task.done()`, `not ready.done()`, `dnswire.parse(reply).answers`.
  Outputs `(bound, [rr.rdata for rr in dnswire.parse(reply).answers])`.
  Observable checks or exceptions `pytest.fail('STUCK: serve() was not ready in time')`.
  S assignments and effects `stop.set`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **_skip_lines** (line 89) `(stderr: str) → list[str]`.
  Caller sites test_listen_errors.py:122, test_listen_errors.py:134, test_listen_errors.py:153, test_listen_errors.py:172.
  B/D switch on `stderr.splitlines()`, `'cannot listen' in line`.
  Outputs `[line for line in stderr.splitlines() if 'cannot listen' in line]`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **_dot_config** (line 93) `(directory: Path, certificate: tuple[bytes, bytes], tls_port: int) → Path`.
  Caller sites test_listen_errors.py:146, test_listen_errors.py:165.
  Outputs `config`.
  S assignments and effects `config.write_text`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_an_address_that_cannot_bind_is_skipped_with_one_line_and_the_others_are_served** (line 107) `(host: str, reason: str, busy_port: int, module_dir: Path, quiet_boot: None, capfd: pytest.CaptureFixture[str]) → None`.
  Fixture domain `pytest.mark.parametrize(('host', 'reason'), UNBINDABLE)`.
  Observable checks or exceptions `bound == [('127.0.0.1', busy_port)]`, `answers == [DNSBL_VIP4]`, `_skip_lines(err) == [SKIPPED.format(host=host, port=busy_port, reason=reason)]`, `'Traceback' not in err`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_an_address_that_cannot_bind_is_skipped_wherever_it_is_in_the_list** (line 126) `(busy_port: int, module_dir: Path, quiet_boot: None, capfd: pytest.CaptureFixture[str]) → None`.
  Observable checks or exceptions `bound == [('127.0.0.1', busy_port)]`, `_skip_lines(capfd.readouterr().err) == [SKIPPED.format(host='127.0.0.2', port=busy_port, reason=IN_USE)]`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_dot_address_that_cannot_bind_is_skipped_and_the_other_dot_addresses_are_served** (line 137) `(tmp_path: Path, module_dir: Path, certificate: tuple[bytes, bytes], quiet_boot: None, capfd: pytest.CaptureFixture[str]) → None`.
  B/D switch on `bound`, `address[1] == tls_port`.
  Observable checks or exceptions `[address for address in bound if address[1] == tls_port] == [('127.0.0.1', tls_port)]`, `len(bound) == 3`, `_skip_lines(capfd.readouterr().err) == [SKIPPED.format(host='127.0.0.2', port=tls_port, reason=IN_USE)]`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_dot_that_binds_nowhere_does_not_stop_the_plain_listeners** (line 156) `(tmp_path: Path, module_dir: Path, certificate: tuple[bytes, bytes], quiet_boot: None, capfd: pytest.CaptureFixture[str]) → None`.
  B/D switch on `bound`, `port == tls_port`.
  Observable checks or exceptions `[port for _, port in bound if port == tls_port] == []`, `len(bound) == 1 and answers == [DNSBL_VIP4]`, `_skip_lines(capfd.readouterr().err) == [SKIPPED.format(host='127.0.0.1', port=tls_port, reason=IN_USE)]`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_dot_setup_that_cannot_be_served_is_one_error_line_and_plain_dns_keeps_serving** (line 180) `(tmp_path: Path, module_dir: Path, quiet_boot: None, capfd: pytest.CaptureFixture[str], config_kwargs: dict[str, Any], reason: str) → None`.
  Fixture domain `pytest.mark.parametrize(('config_kwargs', 'reason'), [({'certref': None}, 'sslcertref is empty'), ({'certref': 'nope'}, "refid 'nope'")], ids=['no-certref', 'missing-cert'])`.
  B/D switch on `err.splitlines()`, `'DNS over TLS' in line`.
  Observable checks or exceptions `len(bound) == 1 and answers == [DNSBL_VIP4]`, `line.startswith(DOT_OFF + str(config)) and reason in line`, `'Traceback' not in err`.
  S assignments and effects `config.write_text`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_when_no_address_binds_each_is_logged_once_and_it_exits_1_without_booting** (line 201) `(busy_port: int, no_boot: None, capfd: pytest.CaptureFixture[str]) → None`.
  Observable checks or exceptions `pfb_dns_proxy.main(argv) == 1`, `capfd.readouterr().err.splitlines() == [SKIPPED.format(host='127.0.0.2', port=busy_port, reason=IN_USE), SKIPPED.format(host='203.0.113.9', port=busy_port, reason=NOT_ON_THIS_BOX), NONE_BOUND]`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_the_real_process_exits_1_with_one_line_per_address_when_none_can_be_bound** (line 215) `(busy_port: int, tmp_path: Path) → None`.
  Observable checks or exceptions `(run.returncode, run.stdout, run.stderr.splitlines()) == (1, '', expected)`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

### tests/dns_proxy/test_integration_unbound.py

Compared the Docker resolver config, query source, log-tail sequencing and expected record sets with actual frontend routing. The ACL assertion uses ALLOWED as its query name.

- **_conf** (line 71) `(port: int, authoritative_port: int, *, observer: bool=False) → str`.
  Caller sites test_integration_unbound.py:185.
  B/D switch on `observer`.
  Outputs `f'server:\n    verbosity: 1\n    interface: 127.0.0.1@{port}\n    proxy-protocol-port: {port}\n    do-ip6: no\n    do-not-query-localhost: no\n    chroot: ""\n    username: ""\n    pidfile: ""\n    do-daemonize: no\n    use-syslog: no\n    logfile: ""\n    log-queries: yes\n    access-control: 0.0.0.0/0 refuse\n    access-control: 127.0.0.0/8 allow\n    access-control: {REFUSED_CLIENT}/32 refuse\n{server_extra}{python_clause}forward-zone:\n    name: "example."\n    forward-addr: 127.0.0.1@{authoritative_port}\n'`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **LogTail.__init__** (line 104) `(self, container: str) → None`.
  S assignments and effects `self.lines: list[str] = []`, `self._cond = threading.Condition()`, `self._proc = subprocess.Popen(['docker', 'logs', '-f', container], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)`, `self._thread = threading.Thread(target=self._pump, daemon=True)`, `self._thread.start`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **LogTail._pump** (line 116) `(self) → None`.
  B/D switch on `self._proc.stdout`.
  Observable checks or exceptions `self._proc.stdout is not None`.
  S assignments and effects `self.lines.append`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **LogTail.mark** (line 123) `(self) → int`.
  Caller sites test_integration_unbound.py:257, test_integration_unbound.py:275, test_integration_unbound.py:303, test_integration_unbound.py:318.
  Outputs `len(self.lines)`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **LogTail.wait_for** (line 127) `(self, needle: str, *, since: int=0) → list[str]`.
  Caller sites test_upstream_observer.py:410, test_unbound_clause_shape.py:101, test_privilege_drop.py:100, test_privilege_drop.py:103.
  B/D switch on `not self._cond.wait_for(lambda: any((needle in line for line in self.lines[since:])), WATCHDOG)`, `self.lines[since:]`.
  Outputs `self.lines[since:]`.
  Observable checks or exceptions `AssertionError(f'no log line containing {needle!r}; saw {self.lines[since:]!r}')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **LogTail.close** (line 134) `(self) → None`.
  S assignments and effects `self._thread.join`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_docker** (line 140) `(*args: str, stdin: str &#124; None=None, timeout: float=120) → subprocess.CompletedProcess[str]`.
  Caller sites test_unbound_clause_shape.py:70, test_unbound_clause_shape.py:82, test_unbound_clause_shape.py:85, test_unbound_clause_shape.py:86.
  B/D switch on `FileNotFoundError`.
  Outputs `subprocess.run(['docker', *args], input=stdin, capture_output=True, text=True, timeout=timeout, check=False)`.
  Observable checks or exceptions `pytest.fail('docker is required for the integration test (this must fail, not skip): &#96;docker&#96; not found')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **_free_port** (line 149) `() → int`.
  Caller sites test_integration_unbound.py:183, test_integration_unbound.py:360, test_integration_unbound.py:419.
  Outputs `probe.getsockname()[1]`.
  B/D/U/S qualified by candidate 4 above. Other branches are delimited by the conditions and effects listed. E new test or helper with no predecessor.

- **RunningUnbound.__init__** (line 156) `(self, port: int, tail: LogTail, authoritative: FakeAuthoritative, conf_dir: Path, observed: bool) → None`.
  S assignments and effects `self.port = port`, `self.tail = tail`, `self.authoritative = authoritative`, `self.zone = authoritative.unbound.zone`, `self.verdicts = authoritative.unbound.verdicts`, `self.observed = observed`, `self.conf_dir = conf_dir`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **RunningUnbound.socket_path** (line 168) `(self) → Path`.
  Outputs `self.conf_dir / pfb_dns_proxy.OBSERVER_SOCKET`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_run_unbound** (line 173) `(tmp_path_factory: pytest.TempPathFactory, *, observer: bool) → Iterator[RunningUnbound]`.
  Caller sites test_integration_unbound.py:209, test_integration_unbound.py:215.
  B/D switch on `probe.returncode != 0`, `_docker('image', 'inspect', IMAGE).returncode != 0`, `build.returncode != 0`, `observer`, `run.returncode != 0`.
  Outputs `RunningUnbound(port, tail, authoritative, conf_dir, observer)`.
  Observable checks or exceptions `pytest.fail(f'docker daemon unreachable (this must fail, not skip): {probe.stderr.strip()}')`, `pytest.fail(f'cannot build the Unbound test image:\n{build.stdout}\n{build.stderr}')`, `pytest.fail(f'cannot start Unbound: {run.stderr}')`.
  S assignments and effects `(conf_dir / 'unbound.conf').write_text`, `authoritative.close`, `tail.close`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **unbound** (line 207) `(tmp_path_factory: pytest.TempPathFactory) → Iterator[RunningUnbound]`.
  Fixture domain `pytest.fixture(scope='module')`.
  Outputs `_run_unbound(tmp_path_factory, observer=False)`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **observed_unbound** (line 213) `(tmp_path_factory: pytest.TempPathFactory) → Iterator[RunningUnbound]`.
  Fixture domain `pytest.fixture(scope='module')`.
  Outputs `_run_unbound(tmp_path_factory, observer=True)`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **slow_authoritative** (line 222) `(unbound: RunningUnbound) → Iterator[None]`.
  Outputs `None`.
  S assignments and effects `unbound.authoritative.delay = AUTHORITATIVE_DELAY`, `unbound.authoritative.delay = 0.0`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_through_frontend** (line 230) `(booted: Booted, unbound: RunningUnbound, scenario: Callable[[tuple[str, int]], Awaitable[T]]) → T`.
  Caller sites test_integration_unbound.py:264, test_integration_unbound.py:282, test_integration_unbound.py:297, test_integration_unbound.py:308.
  Outputs `asyncio.run(main())`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_through_frontend.main** (line 233) `() → T`.
  B/D switch on `unbound.observed`.
  Outputs `await scenario(server)`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **_answers** (line 246) `(wire: bytes) → list[tuple[str, int, bytes]]`.
  Caller sites test_safesearch.py:130, test_safesearch.py:138, test_safesearch.py:193, test_safesearch.py:209.
  B/D switch on `dnswire.parse(wire).answers`.
  Outputs `[(rr.name, rr.rtype, rr.rdata) for rr in dnswire.parse(wire).answers]`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **_dnsbl_rows** (line 250) `(booted: Booted) → list[list[str]]`.
  Caller sites test_integration_unbound.py:269, test_integration_unbound.py:311, test_integration_unbound.py:380, test_integration_unbound.py:481.
  B/D switch on `booted.log`, `name.endswith('dnsbl.log')`.
  Outputs `[next(csv.reader([line])) for name, line in booted.log if name.endswith('dnsbl.log')]`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **test_blocked_name_is_answered_by_the_proxy_and_unbound_never_logs_it** (line 254) `(booted: Booted, unbound: RunningUnbound) → None`.
  B/D switch on `logged`, `_dnsbl_rows(booted)`, `'blocked.example' in line`.
  Observable checks or exceptions `_answers(blocked) == [(BLOCKED, dnswire.TYPE_A, VIP4)]`, `_answers(allowed) == [(ALLOWED, dnswire.TYPE_A, bytes([192, 0, 2, 77]))]`, `[line for line in logged if 'blocked.example' in line] == []`, `[row[2] for row in _dnsbl_rows(booted)] == ['blocked.example']`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_blocked_name_is_answered_by_the_proxy_and_unbound_never_logs_it.scenario** (line 259) `(server: tuple[str, int]) → tuple[bytes, bytes]`.
  Outputs `(blocked, allowed)`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_allowed_name_carries_unbounds_answer_and_unbounds_log_shows_the_real_client** (line 272) `(booted: Booted, unbound: RunningUnbound) → None`.
  B/D switch on `(udp, tcp)`, `logged`.
  Observable checks or exceptions `(parsed.rcode, parsed.flags & dnswire.RA) == (0, dnswire.RA)`, `_answers(reply) == [(ALLOWED, dnswire.TYPE_A, bytes([192, 0, 2, 77]))]`, `any((f'{ALLOWED_CLIENT} {ALLOWED} A IN' in line for line in logged))`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_allowed_name_carries_unbounds_answer_and_unbounds_log_shows_the_real_client.scenario** (line 277) `(server: tuple[str, int]) → tuple[bytes, bytes]`.
  Outputs `(udp, tcp)`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_client_in_a_refused_subnet_gets_refused_through_the_proxy** (line 291) `(booted: Booted, unbound: RunningUnbound) → None`.
  B/D switch on `(udp, tcp)`.
  Observable checks or exceptions `[dnswire.parse(reply).rcode for reply in (udp, tcp)] == [5, 5]`, `[dnswire.parse(reply).answers for reply in (udp, tcp)] == [[], []]`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_client_in_a_refused_subnet_gets_refused_through_the_proxy.scenario** (line 292) `(server: tuple[str, int]) → tuple[bytes, bytes]`.
  Outputs `(udp, tcp)`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_cname_chain_reaching_a_blocked_name_gets_the_block_answer** (line 302) `(booted: Booted, unbound: RunningUnbound) → None`.
  Observable checks or exceptions `_answers(reply) == [('alias.example.', dnswire.TYPE_A, VIP4)]`, `(row[0], row[2], row[3]) == ('DNSBL-python', 'alias.example', ALLOWED_CLIENT)`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_cname_chain_reaching_a_blocked_name_gets_the_block_answer.scenario** (line 305) `(server: tuple[str, int]) → bytes`.
  Outputs `(await udp_exchange(server, build_query('alias.example.'), source=ALLOWED_CLIENT))[0]`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_safesearch_cname_redirect_gives_the_client_the_cname_and_the_chased_address** (line 315) `(ss_booted: Booted, unbound: RunningUnbound) → None`.
  B/D switch on `logged`.
  Observable checks or exceptions `_answers(reply) == [('duck.example.', dnswire.TYPE_CNAME, dnswire.encode_name('safe.duck.example.')), ('safe.duck.example.', dnswire.TYPE_A, bytes([192, 0, 2, 88]))]`, `any((f'{ALLOWED_CLIENT} duck.example. A IN' in line for line in logged))`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_safesearch_cname_redirect_gives_the_client_the_cname_and_the_chased_address.scenario** (line 320) `(server: tuple[str, int]) → bytes`.
  Outputs `(await udp_exchange(server, build_query('duck.example.'), source=ALLOWED_CLIENT))[0]`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_safesearch_target_without_an_address_gets_the_modules_baked_address** (line 340) `(ss_booted: Booted, unbound: RunningUnbound, name: str, target: str, baked: str) → None`.
  Fixture domain `pytest.mark.parametrize(('name', 'target', 'baked'), [('nodata.example.', 'nodata-target.example.', '198.51.100.8'), ('nx.example.', 'nx-target.example.', '198.51.100.10')], ids=['target-has-no-data', 'target-does-not-exist'])`.
  B/D switch on `baked.split('.')`.
  Observable checks or exceptions `_answers(reply) == [(name, dnswire.TYPE_A, bytes((int(octet) for octet in baked.split('.'))))]`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_safesearch_target_without_an_address_gets_the_modules_baked_address.scenario** (line 345) `(server: tuple[str, int]) → bytes`.
  Outputs `(await tcp_exchange(server, build_query(name), source=ALLOWED_CLIENT_TCP))[0]`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_dot_client_gets_dnsbl_and_unbound_answers_and_unbounds_log_shows_the_tls_client** (line 353) `(booted: Booted, unbound: RunningUnbound, tmp_path: Path) → None`.
  B/D switch on `logged`, `_dnsbl_rows(booted)`, `'blocked.example' in line`.
  Observable checks or exceptions `_answers(blocked) == [(BLOCKED, dnswire.TYPE_A, VIP4)]`, `_answers(allowed) == [(ALLOWED, dnswire.TYPE_A, bytes([192, 0, 2, 77]))]`, `[line for line in logged if 'blocked.example' in line] == []`, `not any((f'127.0.0.1 {ALLOWED}' in line for line in logged))`, `[row[2] for row in _dnsbl_rows(booted)] == ['blocked.example']`.
  S assignments and effects `trust.write_bytes`, `config.write_text`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_dot_client_gets_dnsbl_and_unbound_answers_and_unbounds_log_shows_the_tls_client.main** (line 364) `() → tuple[bytes, bytes]`.
  Outputs `(blocked, allowed)`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_without_a_module_a_listed_name_is_answered_by_unbound_and_its_log_shows_the_real_client** (line 389) `(unbound: RunningUnbound) → None`.
  B/D switch on `(udp, tcp)`, `logged`.
  Observable checks or exceptions `_answers(reply) == [(BLOCKED, dnswire.TYPE_A, bytes([192, 0, 2, 99]))]`, `any((f'{ALLOWED_CLIENT} {BLOCKED} A IN' in line for line in logged))`, `not any((f'127.0.0.1 {BLOCKED}' in line for line in logged))`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_without_a_module_a_listed_name_is_answered_by_unbound_and_its_log_shows_the_real_client.main** (line 394) `() → tuple[bytes, bytes]`.
  Outputs `(udp, tcp)`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_without_a_module_dot_forwards_a_listed_name_and_unbounds_log_shows_the_tls_client** (line 412) `(unbound: RunningUnbound, tmp_path: Path) → None`.
  B/D switch on `logged`.
  Observable checks or exceptions `_answers(asyncio.run(main())) == [(BLOCKED, dnswire.TYPE_A, bytes([192, 0, 2, 99]))]`, `not any((f'127.0.0.1 {BLOCKED}' in line for line in logged))`.
  S assignments and effects `trust.write_bytes`, `config.write_text`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_without_a_module_dot_forwards_a_listed_name_and_unbounds_log_shows_the_tls_client.main** (line 423) `() → bytes`.
  Outputs `(await dot_exchange(server, build_query(BLOCKED), trust, source=ALLOWED_CLIENT_TCP))[0]`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_the_real_process_starts_with_no_pfb_unbound_py_and_forwards_to_a_real_unbound** (line 436) `(unbound: RunningUnbound, tmp_path: Path) → None`.
  Observable checks or exceptions `_answers(reply) == [(BLOCKED, dnswire.TYPE_A, bytes([192, 0, 2, 99]))]`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer** (line 453) `(gp_booted: Booted, unbound: RunningUnbound, slow_authoritative: None, transport: str, filtered_first: bool) → None`.
  Fixture domain `pytest.mark.parametrize('filtered_first', [False, True], ids=['bypassed-first', 'filtered-first'])`, `pytest.mark.parametrize('transport', ['udp', 'tcp'])`.
  B/D switch on `transport == 'udp'`, `filtered_first`, `names`, `zip(names, rounds, strict=True)`, `clients`, `range(ROUNDS[transport])`, `_dnsbl_rows(gp_booted)`.
  Observable checks or exceptions `_answers(by_client[FILTERED_CLIENT]) == [(name, dnswire.TYPE_A, VIP4)]`, `_answers(by_client[BYPASSED_CLIENT]) == [(name, dnswire.TYPE_CNAME, dnswire.encode_name(BLOCKED)), (BLOCKED, dnswire.TYPE_A, bytes([192, 0, 2, 99]))]`, `[(row[2], row[3]) for row in _dnsbl_rows(gp_booted)] == [(n.rstrip('.'), FILTERED_CLIENT) for n in names]`.
  S assignments and effects `unbound.zone[name, dnswire.TYPE_A] = [f'{name} 300 IN CNAME {BLOCKED}', f'{BLOCKED} 300 IN A 192.0.2.99']`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer.scenario** (line 466) `(server: tuple[str, int]) → list[list[bytes]]`.
  B/D switch on `clients`, `names`.
  Outputs `[await exchange(server, [(client, build_query(name)) for client in clients]) for name in names]`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **_fresh** (line 551) `(prefix: str) → str`.
  Caller sites test_integration_unbound.py:573, test_integration_unbound.py:596, test_integration_unbound.py:617, test_integration_unbound.py:661.
  Outputs `f'{prefix}-{uuid.uuid4().hex[:10]}.example.'`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_upstream_blocks** (line 556) `(booted: Booted, name: str) → list[tuple[str, str, str, str, str]]`.
  Caller sites test_upstream_observer.py:194, test_upstream_observer.py:213, test_upstream_observer.py:219, test_upstream_observer.py:224.
  B/D switch on `rows`, `r[5] == 'Upstream_Block' and r[2] == name.rstrip('.')`.
  Outputs `[(r[5], r[7], r[8], r[3], r[10]) for r in rows if r[5] == 'Upstream_Block' and r[2] == name.rstrip('.')]`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **_logged_through** (line 562) `(booted: Booted, name: str) → None`.
  Caller sites test_integration_unbound.py:580, test_integration_unbound.py:605, test_integration_unbound.py:630.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_each_upstream_signature_is_logged_as_the_module_logs_it_inside_unbound** (line 570) `(fwd_booted: Booted, observed_unbound: RunningUnbound, signature: Signature, edns: bool) → None`.
  Fixture domain `pytest.mark.parametrize('edns', [False, True], ids=['client-without-edns', 'client-with-edns'])`, `pytest.mark.parametrize('signature', SIGNATURES.values(), ids=SIGNATURES.keys())`.
  B/D switch on `signature.block is None`.
  Outputs `None`.
  Observable checks or exceptions `rows == []`, `set(rows) == {('Upstream_Block', label, feed, ALLOWED_CLIENT, 'A')}`, `signature.retried or len(rows) == 1`.
  S assignments and effects `observed_unbound.verdicts[name] = signature.verdict`, `observed_unbound.verdicts[sentinel] = SENTINEL`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_each_upstream_signature_is_logged_as_the_module_logs_it_inside_unbound.scenario** (line 577) `(server: tuple[str, int]) → None`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_an_upstream_block_is_logged_for_the_client_that_asked_over_udp_and_over_tcp** (line 593) `(fwd_booted: Booted, observed_unbound: RunningUnbound) → None`.
  B/D switch on `(udp_name, tcp_name)`.
  Observable checks or exceptions `_upstream_blocks(fwd_booted, udp_name) == [(*block, ALLOWED_CLIENT, 'A')]`, `_upstream_blocks(fwd_booted, tcp_name) == [(*block, ALLOWED_CLIENT_TCP, 'A')]`.
  S assignments and effects `observed_unbound.verdicts[name] = UpstreamVerdict(NXDOMAIN, ede=((EDE_BLOCKED, 'Blocked'),))`, `observed_unbound.verdicts[sentinel] = SENTINEL`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_an_upstream_block_is_logged_for_the_client_that_asked_over_udp_and_over_tcp.scenario** (line 601) `(server: tuple[str, int]) → None`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_an_upstream_block_is_logged_once_when_unbound_fetched_it_not_for_each_client_it_answers** (line 613) `(fwd_booted: Booted, observed_unbound: RunningUnbound) → None`.
  Observable checks or exceptions `(fetched, asked_upstream()) == (1, 1)`, `_upstream_blocks(fwd_booted, name) == [('Upstream_Block', 'EDE15 (Blocked)', 'Blocked', ALLOWED_CLIENT, 'A')]`.
  S assignments and effects `observed_unbound.verdicts[name] = UpstreamVerdict(NXDOMAIN, ede=((EDE_BLOCKED, 'Blocked'),))`, `observed_unbound.verdicts[sentinel] = SENTINEL`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_an_upstream_block_is_logged_once_when_unbound_fetched_it_not_for_each_client_it_answers.asked_upstream** (line 622) `() → int`.
  Caller sites test_integration_unbound.py:634, test_integration_unbound.py:627.
  B/D switch on `upstream.queries`.
  Outputs `[dnswire.parse(wire).questions[0].name.lower() for wire in upstream.queries].count(name)`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **test_an_upstream_block_is_logged_once_when_unbound_fetched_it_not_for_each_client_it_answers.scenario** (line 625) `(server: tuple[str, int]) → int`.
  Outputs `fetched`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_ede_codes** (line 638) `(message: dnswire.Message) → list[int]`.
  Caller sites test_integration_unbound.py:668.
  B/D switch on `rr.rtype == dnswire.TYPE_OPT`, `len(data) >= 4`, `code == 15`, `message.additional`.
  Outputs `codes`.
  S assignments and effects `codes.append`.
  B/D/U/S qualified by candidate 5 above. Other branches are delimited by the conditions and effects listed. E new test or helper with no predecessor.

- **test_unbound_hides_the_upstream_signals_from_the_proxy_which_is_why_the_observer_exists** (line 655) `(fwd_booted: Booted, unbound: RunningUnbound, verdict: UpstreamVerdict) → None`.
  Fixture domain `pytest.mark.parametrize('verdict', [UpstreamVerdict(NXDOMAIN, ra=False), UpstreamVerdict(NXDOMAIN, ede=((EDE_BLOCKED, 'Blocked'),))], ids=['nxra', 'ede15'])`.
  Observable checks or exceptions `(reply.rcode, bool(reply.flags & dnswire.RA), bool(reply.flags & dnswire.AA), _ede_codes(reply)) == (NXDOMAIN, True, False, [])`.
  S assignments and effects `unbound.verdicts[name] = verdict`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_unbound_hides_the_upstream_signals_from_the_proxy_which_is_why_the_observer_exists.scenario** (line 664) `(server: tuple[str, int]) → bytes`.
  Outputs `(await udp_exchange(server, build_query(name, edns=True), source=ALLOWED_CLIENT))[0]`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

### tests/dns_proxy/test_hostile.py

Compared parser caps, connected datagram IDs, TCP reconnect and timing assertions to their production guards. The bounded cap is an intentional compatibility tradeoff.

- **_hdr** (line 41) `(qd: int=0, an: int=0, ns: int=0, ar: int=0, *, flags: int=256, qid: int=43981) → bytes`.
  Caller sites test_hostile.py:51, test_hostile.py:62, test_hostile.py:67, test_hostile.py:103.
  Outputs `struct.pack('!HHHHHH', qid, flags, qd, an, ns, ar)`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_null_rr** (line 45) `(owner: bytes) → bytes`.
  Caller sites test_hostile.py:71, test_hostile.py:120.
  Outputs `owner + struct.pack('!HHIH', 10, 1, 0, 0)`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_chain_of_questions** (line 49) `(count: int) → bytes`.
  Caller sites test_hostile.py:103.
  B/D switch on `range(count - 1)`.
  Outputs `bytes(out)`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **_wide_name_questions** (line 60) `(count: int) → bytes`.
  Caller sites test_hostile.py:103.
  Outputs `_hdr(count) + b'\x01a' * 127 + b'\x00' + QTC + (b'\xc0\x0c' + QTC) * (count - 1)`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_pointer_chain_rrs** (line 65) `(count: int) → bytes`.
  Caller sites test_hostile.py:92, test_hostile.py:97.
  B/D switch on `range(count)`.
  Outputs `bytes(out)`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **_resolve_timed** (line 76) `(booted: Booted, wire: bytes, forward: Any=None) → tuple[bytes &#124; None, float]`.
  Caller sites test_hostile.py:109, test_hostile.py:121, test_hostile.py:132, test_hostile.py:316.
  Outputs `asyncio.run(scenario())`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_resolve_timed.scenario** (line 77) `() → tuple[bytes &#124; None, float]`.
  Outputs `(reply, time.perf_counter() - started)`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_a_chain_of_200_compression_pointers_is_rejected_in_milliseconds** (line 89) `() → None`.
  Observable checks or exceptions `time.perf_counter() - started < SLOW`, `pytest.raises(dnswire.WireError, match='pointer')`.
  B/D/U/S qualified by candidate 6 above. Other branches are delimited by the conditions and effects listed. E new test or helper with no predecessor.

- **test_a_chain_of_100_compression_pointers_is_still_a_name** (line 96) `() → None`.
  B/D switch on `message.answers`.
  Observable checks or exceptions `[rr.name for rr in message.answers] == ['a.'] * 100`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_query_without_exactly_one_question_gets_a_header_only_formerr_without_being_parsed** (line 106) `(booted: Booted, bomb: bytes) → None`.
  Fixture domain `pytest.mark.parametrize('bomb', [_chain_of_questions(4000), _wide_name_questions(8000), _hdr(2) + b'\x01a\x00' + QTC + b'\xc0\x0c' + QTC], ids=['chain-of-questions', 'wide-name-pointer-questions', 'two-questions'])`.
  Observable checks or exceptions `reply is not None and len(reply) == 12`, `(parsed.id, parsed.rcode, parsed.flags & (dnswire.QR &#124; dnswire.RD)) == (43981, 1, dnswire.QR &#124; dnswire.RD)`, `elapsed < SLOW`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_query_carrying_more_than_8_other_records_gets_a_header_only_formerr** (line 117) `(booted: Booted, extra: int, formerr: bool) → None`.
  Fixture domain `pytest.mark.parametrize(('extra', 'formerr'), [(8, False), (9, True)])`.
  Observable checks or exceptions `reply is not None`, `(len(reply) == 12 and dnswire.parse(reply).rcode == 1) is formerr`, `formerr or dnswire.parse(reply).answers`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_truncated_packet_with_qr_set_is_dropped_not_answered_with_formerr** (line 130) `(booted: Booted) → None`.
  Observable checks or exceptions `_resolve_timed(booted, truncated_response)[0] is None`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **_Collector.__init__** (line 139) `(self) → None`.
  S assignments and effects `self.replies: list[bytes] = []`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_Collector.datagram_received** (line 142) `(self, data: bytes, addr: Any) → None`.
  S assignments and effects `self.replies.append`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_udp_queries_beyond_the_in_flight_limit_are_dropped_with_one_log_line** (line 146) `(booted: Booted, monkeypatch: pytest.MonkeyPatch) → None`.
  B/D switch on `replies`, `warnings`, `'in flight' in str(w)`.
  Observable checks or exceptions `(forwarded, answered) == (4, 4)`, `[dnswire.parse(reply).rcode for reply in replies] == [2, 2, 2, 2]`, `len([w for w in warnings if 'in flight' in str(w)]) == 1`.
  S assignments and effects `monkeypatch.setattr`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_udp_queries_beyond_the_in_flight_limit_are_dropped_with_one_log_line.scenario** (line 152) `() → tuple[int, int, list[bytes]]`.
  B/D switch on `len(collector.replies) < 4`, `range(10)`.
  Outputs `(len(upstream.headers), len(collector.replies), collector.replies)`.
  S assignments and effects `transport.sendto`, `transport.close`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail** (line 179) `(booted: Booted, monkeypatch: pytest.MonkeyPatch) → None`.
  Observable checks or exceptions `dnswire.parse(asyncio.run(scenario())).rcode == 2`, `errors == [] and len(warnings) == 1`.
  S assignments and effects `monkeypatch.setattr`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail.out_of_descriptors** (line 188) `(self: Any, factory: Any, *args: Any, **kwargs: Any) → Any`.
  B/D switch on `kwargs.get('remote_addr') == ('127.0.0.1', 9)`.
  Outputs `await real(self, factory, *args, **kwargs)`.
  Observable checks or exceptions `OSError(errno.EMFILE, 'Too many open files')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail.scenario** (line 193) `() → bytes`.
  Outputs `(await udp_exchange(server, build_query(ALLOWED)))[0]`.
  S assignments and effects `monkeypatch.setattr`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_a_tcp_client_that_stops_reading_loses_its_connection** (line 209) `(booted: Booted, monkeypatch: pytest.MonkeyPatch) → None`.
  S assignments and effects `monkeypatch.setattr`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_a_tcp_client_that_stops_reading_loses_its_connection.drain_that_never_finishes_on_the_server_side** (line 213) `(self: asyncio.StreamWriter) → None`.
  B/D switch on `self.get_extra_info('sockname')[1] == server_port`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **test_a_tcp_client_that_stops_reading_loses_its_connection.scenario** (line 220) `() → bytes`.
  Outputs `rest`.
  S assignments and effects `monkeypatch.setattr`, `writer.write`, `writer.close`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_a_hung_test_is_failed_by_the_alarm_instead_of_stalling_the_run** (line 243) `(tmp_path: Path) → None`.
  Observable checks or exceptions `run.returncode == 1 and 'test exceeded 1 s' in run.stdout`.
  S assignments and effects `(tmp_path / 'test_spin.py').write_text`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **_AnswersOnceThenCloses._tcp_client** (line 265) `(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) → None`.
  B/D switch on `asyncio.IncompleteReadError`.
  S assignments and effects `self.headers.append`, `writer.write`, `writer.close`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **test_an_upstream_tcp_connection_unbound_closed_while_idle_is_reopened_once** (line 279) `(booted: Booted) → None`.
  B/D switch on `replies`.
  Observable checks or exceptions `[(dnswire.parse(r).id, dnswire.parse(r).rcode, len(dnswire.parse(r).answers)) for r in replies] == [(1, 0, 1), (2, 0, 1)]`, `connections == 2`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_an_upstream_tcp_connection_unbound_closed_while_idle_is_reopened_once.scenario** (line 280) `() → tuple[list[bytes], int]`.
  B/D switch on `(1, 2)`.
  Outputs `(replies, len(upstream.headers))`.
  S assignments and effects `writer.write`, `replies.append`, `writer.close`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **test_the_question_class_reaches_the_module** (line 306) `(booted: Booted, monkeypatch: pytest.MonkeyPatch) → None`.
  Observable checks or exceptions `seen[0] == 3`.
  S assignments and effects `monkeypatch.setattr`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_the_question_class_reaches_the_module.spy** (line 310) `(id: int, event: int, qstate: Any, qdata: Any) → bool`.
  Caller sites test_privilege_drop.py:82, test_privilege_drop.py:83.
  Outputs `real(id, event, qstate, qdata)`.
  S assignments and effects `seen.append`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_a_name_first_written_beyond_the_14_bit_pointer_range_is_never_a_pointer_target** (line 320) `() → None`.
  B/D switch on `('x', 'y')`, `dnswire.parse(wire).answers`.
  Observable checks or exceptions `len(wire) > 16384 + 40`, `[rr.name for rr in dnswire.parse(wire).answers] == ['a.example.', 'x.late.example.', 'y.late.example.']`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **_ScriptedUnbound.__init__** (line 336) `(self, script: Callable[[dnswire.Message], list[bytes]]) → None`.
  S assignments and effects `self.script = script`, `self.transport: asyncio.DatagramTransport &#124; None = None`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_ScriptedUnbound.connection_made** (line 340) `(self, transport: asyncio.BaseTransport) → None`.
  S assignments and effects `self.transport = transport`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_ScriptedUnbound.datagram_received** (line 343) `(self, data: bytes, addr: Any) → None`.
  B/D switch on `self.script(dnswire.parse(split_proxy_header(data)[1]))`.
  Observable checks or exceptions `self.transport is not None`.
  S assignments and effects `self.transport.sendto`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **_reply_for** (line 349) `(query: dnswire.Message, qid: int, address: str) → bytes`.
  Caller sites test_hostile.py:378, test_hostile.py:379, test_hostile.py:391.
  Outputs `dnswire.encode(dnswire.Message(qid, flags, query.questions, [dnswire.rr_from_text(f'{ALLOWED} 300 IN A {address}')]))`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_asked_over_udp** (line 356) `(booted: Booted, script: Callable[[dnswire.Message], list[bytes]]) → dnswire.Message`.
  Caller sites test_hostile.py:381, test_hostile.py:394.
  Outputs `dnswire.parse(asyncio.run(scenario()))`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_asked_over_udp.scenario** (line 359) `() → bytes`.
  Outputs `(await udp_exchange(server, build_query(ALLOWED, qid=4660)))[0]`.
  S assignments and effects `upstream.close`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_upstream_replies_with_another_id_or_under_2_bytes_are_ignored_until_the_right_one_arrives** (line 374) `(booted: Booted) → None`.
  B/D switch on `reply.answers`.
  Observable checks or exceptions `(reply.id, reply.rcode) == (4660, 0)`, `[rr.rdata for rr in reply.answers] == [bytes([192, 0, 2, 77])]`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_upstream_replies_with_another_id_or_under_2_bytes_are_ignored_until_the_right_one_arrives.script** (line 377) `(query: dnswire.Message) → list[bytes]`.
  Caller sites test_hostile.py:345.
  Outputs `[forged, b'', b'\x12', _reply_for(query, query.id, GENUINE)]`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_only_upstream_replies_that_are_not_for_this_query_give_servfail_after_the_timeout** (line 387) `(booted: Booted, kind: str) → None`.
  Fixture domain `pytest.mark.parametrize('kind', ['another-id', 'empty', 'one-byte'])`.
  Observable checks or exceptions `(reply.id, reply.rcode, reply.answers) == (4660, 2, [])`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_only_upstream_replies_that_are_not_for_this_query_give_servfail_after_the_timeout.script** (line 390) `(query: dnswire.Message) → list[bytes]`.
  Caller sites test_hostile.py:345.
  Outputs `[forged[kind]]`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

### tests/dns_proxy/test_frontend_e2e.py

Compared qstate mutations, logging consumers, real socket endpoint handling and replacement serialization. The forwarded/replaced identity test does not observe an in-place mutation.

- **_resolve** (line 49) `(booted: Booted, wire: bytes, forward: Any, client: str=CLIENT) → bytes &#124; None`.
  Caller sites test_safesearch.py:123, test_safesearch.py:137, test_safesearch.py:149, test_safesearch.py:159.
  Outputs `asyncio.run(frontend.resolve(wire, client, forward))`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_answers** (line 54) `(reply: dnswire.Message) → list[tuple[str, int, bytes]]`.
  Caller sites test_safesearch.py:130, test_safesearch.py:138, test_safesearch.py:193, test_safesearch.py:209.
  B/D switch on `reply.answers`.
  Outputs `[(rr.name, rr.rtype, rr.rdata) for rr in reply.answers]`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **_log_rows** (line 58) `(booted: Booted, name: str) → list[list[str]]`.
  Caller sites test_frontend_e2e.py:106, test_frontend_e2e.py:146, test_frontend_e2e.py:171, test_frontend_e2e.py:183.
  B/D switch on `booted.log`, `log.endswith(name)`.
  Outputs `[next(csv.reader([line])) for log, line in booted.log if log.endswith(name)]`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **test_blocked_name_gets_the_block_answer_and_never_reaches_unbound** (line 65) `(booted: Booted) → None`.
  Observable checks or exceptions `(reply.id, reply.rcode, reply.flags & (dnswire.QR &#124; dnswire.RD &#124; dnswire.RA)) == (48879, 0, dnswire.QR &#124; dnswire.RD &#124; dnswire.RA)`, `reply.questions == dnswire.parse(query).questions`, `_answers(reply) == [(BLOCKED, dnswire.TYPE_A, VIP4)]`, `unbound.queries == []`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_blocked_aaaa_gets_the_ipv6_block_address** (line 79) `(booted: Booted) → None`.
  B/D switch on `reply.answers`.
  Observable checks or exceptions `[(rr.rtype, rr.rdata) for rr in reply.answers] == [(dnswire.TYPE_AAAA, ipaddress.IPv6Address(DNSBL_IPV6).packed)]`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_blocked_type_without_an_address_gets_nodata_with_soa** (line 86) `(booted: Booted) → None`.
  B/D switch on `reply.authority`.
  Observable checks or exceptions `(reply.rcode, reply.answers) == (0, [])`, `[(rr.name, rr.rtype) for rr in reply.authority] == [(BLOCKED, dnswire.TYPE_SOA)]`, `reply.authority[0].rdata.startswith(b'\x03pfb\x07invalid\x00')`, `unbound.queries == []`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_block_answer_keeps_the_client_case_clears_rd_and_echoes_edns** (line 95) `(booted: Booted) → None`.
  B/D switch on `reply.additional`.
  Observable checks or exceptions `reply.flags & dnswire.RD == 0`, `reply.questions[0].name == 'BlOcKeD.ExAmPlE.'`, `reply.answers[0].name == 'BlOcKeD.ExAmPlE.'`, `[rr.rtype for rr in reply.additional] == [dnswire.TYPE_OPT]`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_block_is_logged_with_the_feed_and_the_client_address** (line 104) `(booted: Booted) → None`.
  Observable checks or exceptions `(row[0], row[2], row[3], row[-1]) == ('DNSBL-python', 'blocked.example', CLIENT, 'A')`, `'TestFeed' in row and 'TestGroup' in row`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_noaaaa_answer_is_nodata_and_fires_the_reply_callback** (line 111) `(booted: Booted, monkeypatch: pytest.MonkeyPatch) → None`.
  B/D switch on `reply.authority`, `calls`.
  Observable checks or exceptions `(reply.rcode, reply.answers, [rr.rtype for rr in reply.authority]) == (0, [], [dnswire.TYPE_SOA])`, `unbound.queries == []`, `[(rep is not None, rcode, addr) for rep, rcode, addr in calls] == [(True, 0, CLIENT)]`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_noaaaa_answer_is_nodata_and_fires_the_reply_callback.spy** (line 115) `(qinfo: Any, qstate: Any, rep: Any, rcode: int, edns: Any, opts: Any, region: Any, **kwargs: Any) → bool`.
  Caller sites test_privilege_drop.py:82, test_privilege_drop.py:83.
  Outputs `real(qinfo, qstate, rep, rcode, edns, opts, region, **kwargs)`.
  S assignments and effects `calls.append`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_python_control_txt_answer_round_trips_through_the_codec** (line 127) `(booted: Booted) → None`.
  Observable checks or exceptions `(name, rtype, rdata) == ('python_control_fail.', dnswire.TYPE_TXT, bytes([len(text)]) + text.encode())`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_allowed_name_is_forwarded_and_the_reply_relayed_byte_for_byte** (line 139) `(booted: Booted) → None`.
  Observable checks or exceptions `unbound.queries == [query]`, `reply == FakeUnbound(ZONE).answer(query)`, `_answers(dnswire.parse(reply)) == [(ALLOWED, dnswire.TYPE_A, bytes([192, 0, 2, 77]))]`, `_log_rows(booted, 'dnsbl.log') == []`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_unbound_reply_is_relayed_byte_for_byte_even_where_our_encoder_would_differ** (line 149) `(booted: Booted) → None`.
  Observable checks or exceptions `_resolve(booted, build_query(ALLOWED, qid=3084, edns=True), forward) == upstream_reply`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_unbound_reply_is_relayed_byte_for_byte_even_where_our_encoder_would_differ.forward** (line 163) `(_wire: bytes) → bytes`.
  Outputs `upstream_reply`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_forwarded_reply_is_logged_against_the_client_not_the_proxy** (line 169) `(booted: Booted) → None`.
  Observable checks or exceptions `'allowed.example' in row and CLIENT in row and ('192.0.2.77' in row)`, `'127.0.0.1' not in row`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_cname_chain_reaching_a_blocked_name_gets_the_block_answer** (line 176) `(booted: Booted) → None`.
  Observable checks or exceptions `unbound.queries == [query]`, `reply != FakeUnbound(ZONE).answer(query)`, `_answers(dnswire.parse(reply or b'')) == [('alias.example.', dnswire.TYPE_A, VIP4)]`, `(row[2], row[3]) == ('alias.example', CLIENT)`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_cname_chain_to_an_allowed_name_is_relayed_unchanged** (line 187) `(booted: Booted) → None`.
  Observable checks or exceptions `_resolve(booted, query, FakeUnbound(ZONE)) == FakeUnbound(ZONE).answer(query)`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_non_query_opcode_bypasses_the_module_and_goes_to_unbound** (line 192) `(booted: Booted) → None`.
  Observable checks or exceptions `_resolve(booted, notify, forward) == b'canned'`, `seen == [notify]`, `booted.log == []`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_non_query_opcode_bypasses_the_module_and_goes_to_unbound.forward** (line 195) `(wire: bytes) → bytes`.
  Outputs `b'canned'`.
  S assignments and effects `seen.append`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_header_only_query_without_a_question_gets_formerr** (line 208) `(booted: Booted) → None`.
  Observable checks or exceptions `(reply.id, reply.rcode, reply.flags & dnswire.QR) == (16962, 1, dnswire.QR)`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_query_with_a_broken_question_gets_formerr** (line 214) `(booted: Booted) → None`.
  Observable checks or exceptions `dnswire.parse(_resolve(booted, wire, FakeUnbound(ZONE)) or b'').rcode == 1`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_packets_that_are_not_queries_are_dropped** (line 219) `(booted: Booted) → None`.
  Observable checks or exceptions `_resolve(booted, response, unbound) is None`, `_resolve(booted, b'\x124\x01', unbound) is None`, `unbound.queries == []`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_unbound_not_answering_gives_servfail** (line 227) `(booted: Booted) → None`.
  Observable checks or exceptions `(reply.id, reply.rcode, reply.questions) == (2827, 2, dnswire.parse(query).questions)`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_unbound_not_answering_gives_servfail.silent** (line 228) `(_wire: bytes) → None`.
  Outputs `None`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_refused_reply_without_a_question_section_is_relayed_and_logged_as_refused** (line 236) `(booted: Booted) → None`.
  Observable checks or exceptions `_resolve(booted, build_query(ALLOWED), forward) == refused`, `'Refused' in row and CLIENT in row`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_refused_reply_without_a_question_section_is_relayed_and_logged_as_refused.forward** (line 240) `(_wire: bytes) → bytes`.
  Outputs `refused`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_unparseable_unbound_reply_gives_servfail** (line 248) `(booted: Booted) → None`.
  Observable checks or exceptions `dnswire.parse(_resolve(booted, build_query(ALLOWED), garbage) or b'').rcode == 2`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_unparseable_unbound_reply_gives_servfail.garbage** (line 249) `(_wire: bytes) → bytes`.
  Outputs `b'\x00\x01'`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_module_exception_gives_servfail** (line 255) `(booted: Booted, monkeypatch: pytest.MonkeyPatch) → None`.
  Observable checks or exceptions `dnswire.parse(_resolve(booted, build_query(ALLOWED), unbound) or b'').rcode == 2`, `unbound.queries == []`.
  S assignments and effects `monkeypatch.setattr`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_module_exception_gives_servfail.explode** (line 256) `(*_args: Any) → bool`.
  Observable checks or exceptions `RuntimeError('module crashed')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_module_error_state_gives_servfail** (line 265) `(booted: Booted, monkeypatch: pytest.MonkeyPatch) → None`.
  Observable checks or exceptions `dnswire.parse(_resolve(booted, build_query(ALLOWED), FakeUnbound(ZONE)) or b'').rcode == 2`.
  S assignments and effects `monkeypatch.setattr`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_module_error_state_gives_servfail.fail** (line 266) `(id: int, event: int, qstate: Any, qdata: Any) → bool`.
  Caller sites test_upstream_observer.py:406, test_unbound_clause_shape.py:84, test_unbound_clause_shape.py:88, test_unbound_clause_shape.py:98.
  Outputs `True`.
  S assignments and effects `qstate.ext_state[id] = shim.MODULE_ERROR`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_restart_next_without_a_planted_cname_referral_gives_servfail** (line 274) `(booted: Booted, monkeypatch: pytest.MonkeyPatch) → None`.
  Observable checks or exceptions `dnswire.parse(_resolve(booted, build_query(ALLOWED), FakeUnbound(ZONE)) or b'').rcode == 2`.
  S assignments and effects `monkeypatch.setattr`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_restart_next_without_a_planted_cname_referral_gives_servfail.restart** (line 277) `(id: int, event: int, qstate: Any, qdata: Any) → bool`.
  Outputs `True`.
  S assignments and effects `qstate.ext_state[id] = shim.MODULE_RESTART_NEXT`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_nxdomain_return_rcode_is_a_bare_nxdomain_even_when_unbound_found_records** (line 285) `(booted: Booted, monkeypatch: pytest.MonkeyPatch) → None`.
  Observable checks or exceptions `(reply.rcode, reply.answers, reply.authority) == (3, [], [])`.
  S assignments and effects `monkeypatch.setattr`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_nxdomain_return_rcode_is_a_bare_nxdomain_even_when_unbound_found_records.nxdomain_block** (line 290) `(id: int, event: int, qstate: Any, qdata: Any) → bool`.
  B/D switch on `event != shim.MODULE_EVENT_MODDONE`.
  Outputs `real(id, event, qstate, qdata)`, `True`.
  S assignments and effects `qstate.return_rcode = shim.RCODE_NXDOMAIN`, `qstate.ext_state[id] = shim.MODULE_FINISHED`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **test_finished_without_any_message_is_servfail** (line 302) `(booted: Booted, monkeypatch: pytest.MonkeyPatch) → None`.
  Observable checks or exceptions `dnswire.parse(_resolve(booted, build_query(ALLOWED), FakeUnbound(ZONE)) or b'').rcode == 2`.
  S assignments and effects `monkeypatch.setattr`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_finished_without_any_message_is_servfail.finish_empty** (line 303) `(id: int, event: int, qstate: Any, qdata: Any) → bool`.
  Outputs `True`.
  S assignments and effects `qstate.ext_state[id] = shim.MODULE_FINISHED`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_servfail_goes_to_the_servfail_callback_not_the_reply_callback** (line 311) `(booted: Booted, monkeypatch: pytest.MonkeyPatch) → None`.
  B/D switch on `('reply', 'reply_servfail')`.
  Observable checks or exceptions `kinds == ['reply_servfail']`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_servfail_goes_to_the_servfail_callback_not_the_reply_callback.recorder** (line 316) `(kind: str) → Any`.
  Caller sites test_frontend_e2e.py:324.
  Outputs `record`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_servfail_goes_to_the_servfail_callback_not_the_reply_callback.recorder.record** (line 317) `(*_args: Any, **_kwargs: Any) → bool`.
  Caller sites test_privilege_drop.py:85, test_privilege_drop.py:86, test_privilege_drop.py:87.
  Outputs `True`.
  S assignments and effects `kinds.append`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_servfail_goes_to_the_servfail_callback_not_the_reply_callback.silent** (line 326) `(_wire: bytes) → None`.
  Outputs `None`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_proxy_endpoints_share_one_family_and_drop_scope_ids** (line 346) `(client: tuple[str, int], local: tuple[str, int], expected: tuple[tuple[str, int], tuple[str, int]]) → None`.
  Fixture domain `pytest.mark.parametrize(('client', 'local', 'expected'), [(('::ffff:192.0.2.10', 1), ('::', 53), (('192.0.2.10', 1), ('0.0.0.0', 53))), (('::ffff:192.0.2.10', 1), ('::ffff:192.0.2.1', 53), (('192.0.2.10', 1), ('192.0.2.1', 53))), (('192.0.2.10', 1), ('0.0.0.0', 53), (('192.0.2.10', 1), ('0.0.0.0', 53))), (('2001:db8::1', 1), ('0.0.0.0', 53), (('2001:db8::1', 1), ('::', 53))), (('fe80::1%eth0', 1), ('::1', 53), (('fe80::1', 1), ('::1', 53)))])`.
  Observable checks or exceptions `pfb_dns_proxy.proxy_endpoints(client, local) == expected`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_shutdown_gives_back_the_stderr_init_standard_replaced** (line 352) `(module_dir: Path, monkeypatch: pytest.MonkeyPatch) → None`.
  Observable checks or exceptions `sys.stderr is not before`, `sys.stderr is before`.
  S assignments and effects `monkeypatch.setattr`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_module_without_a_log_dir_gets_a_stderr_sink_instead_of_recursing** (line 367) `(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) → None`.
  Observable checks or exceptions `getattr(handler, 'stream', None) is sys.__stderr__`, `logging.root.handlers == []`.
  S assignments and effects `monkeypatch.setattr`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_parse_hostport_handles_ipv4_ipv6_and_rejects_garbage** (line 384) `() → None`.
  B/D switch on `('5353', 'host:port', '127.0.0.1:99999')`.
  Observable checks or exceptions `pfb_dns_proxy.parse_hostport('127.0.0.1:5353') == ('127.0.0.1', 5353)`, `pfb_dns_proxy.parse_hostport('[::1]:5353') == ('::1', 5353)`, `pytest.raises(ValueError)`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_cli_defaults_match_the_documented_contract** (line 392) `() → None`.
  Observable checks or exceptions `(args.listen, args.port, args.upstream, args.module_dir) == (None, 53, '127.0.0.1:5353', '/var/unbound')`, `(args.listen, args.port) == (['127.0.0.1', '::1'], 5300)`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_udp_and_tcp_listeners_block_locally_and_forward_with_a_proxyv2_header** (line 402) `(booted: Booted) → None`.
  B/D switch on `(out.udp_blocked, out.tcp_blocked)`.
  Observable checks or exceptions `_answers(dnswire.parse(blocked)) == [(BLOCKED, dnswire.TYPE_A, VIP4)]`, `(out.udp_allowed, out.tcp_allowed) == (expected, expected)`, `out.headers == [proxyv2.header(out.udp_client, out.server, tcp=False), proxyv2.header(out.tcp_client, out.server, tcp=True)]`, `out.udp_client[0] == '127.0.0.5' and out.tcp_client[0] == '127.0.0.6'`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_udp_and_tcp_listeners_block_locally_and_forward_with_a_proxyv2_header.scenario** (line 405) `() → SimpleNamespace`.
  Outputs `out`.
  Observable checks or exceptions `upstream.headers == []`.
  S assignments and effects `out.udp_blocked, _ = await udp_exchange(server, build_query(BLOCKED))`, `out.tcp_blocked, _ = await tcp_exchange(server, build_query(BLOCKED))`, `out.udp_allowed, out.udp_client = await udp_exchange(server, build_query(ALLOWED), source='127.0.0.5')`, `out.tcp_allowed, out.tcp_client = await tcp_exchange(server, build_query(ALLOWED), source='127.0.0.6')`, `out.headers = list(upstream.headers)`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_tcp_client_connection_reuses_one_upstream_connection_and_header** (line 433) `(booted: Booted) → None`.
  B/D switch on `replies`.
  Observable checks or exceptions `[dnswire.parse(reply).id for reply in replies] == [1, 2]`, `len(headers) == 1`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_tcp_client_connection_reuses_one_upstream_connection_and_header.scenario** (line 434) `() → tuple[list[bytes], list[bytes]]`.
  B/D switch on `(1, 2)`.
  Outputs `(replies, list(upstream.headers))`.
  S assignments and effects `writer.write`, `replies.append`, `writer.close`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **test_udp_query_unanswered_by_unbound_gets_servfail** (line 456) `(booted: Booted) → None`.
  Observable checks or exceptions `(reply.id, reply.rcode) == (9, 2)`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_udp_query_unanswered_by_unbound_gets_servfail.scenario** (line 457) `() → bytes`.
  Outputs `(await udp_exchange(server, build_query(ALLOWED, qid=9)))[0]`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down** (line 470) `(module_dir: Path, monkeypatch: pytest.MonkeyPatch) → None`.
  Observable checks or exceptions `_answers(dnswire.parse(reply)) == [(BLOCKED, dnswire.TYPE_A, VIP4)]`, `booted_modules[0] is not before`, `sys.modules.get('pfb_unbound') is before`.
  S assignments and effects `monkeypatch.setattr`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down.boot_without_log_files** (line 479) `(directory: str) → Any`.
  Outputs `module`.
  S assignments and effects `booted_modules.append`, `monkeypatch.setattr`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down.scenario** (line 490) `() → bytes`.
  Outputs `(await udp_exchange(server, build_query(BLOCKED)))[0]`.
  S assignments and effects `stop.set`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

### tests/dns_proxy/test_dot.py

Compared XML settings, load_cert_chain, exception translation and per-address startup. The tests model a finite list of expected setup failures.

- **_write_config** (line 47) `(tmp_path: Path, *, entries: str &#124; None=None, **kwargs: Any) → Path`.
  Caller sites test_dot.py:60, test_dot.py:71, test_dot.py:80, test_dot.py:86.
  B/D switch on `entries is None`.
  Outputs `path`.
  S assignments and effects `path.write_text`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **test_enabled_resolver_gives_its_port_certificate_and_key** (line 59) `(tmp_path: Path) → None`.
  Observable checks or exceptions `(settings.port, settings.chain_pem, settings.key_pem) == (8853, CRT, KEY)`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_tls_port_is_pfsenses_tlsport_and_falls_back_to_853_when_it_is_not_a_port** (line 68) `(tmp_path: Path, tlsport: object, expected: int) → None`.
  Fixture domain `pytest.mark.parametrize(('tlsport', 'expected'), [(None, 853), ('', 853), ('abc', 853), ('0', 853), ('65536', 853), ('-1', 853), (1, 1), (65535, 65535), (443, 443)])`.
  Observable checks or exceptions `pfsense_dot.read_settings(_write_config(tmp_path, tlsport=tlsport)).port == expected`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_the_ca_chain_follows_the_certificate_as_unbound_is_given_it** (line 74) `(tmp_path: Path) → None`.
  Observable checks or exceptions `settings.chain_pem == b'\n'.join([CRT, CA1, CA2])`.
  S assignments and effects `b'\n'.join`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_ca_chain_that_loops_or_breaks_ends_instead_of_hanging** (line 84) `(tmp_path: Path) → None`.
  Observable checks or exceptions `pfsense_dot.read_settings(_write_config(tmp_path, entries=looping)).chain_pem == b'\n'.join([CRT, CA1])`, `pfsense_dot.read_settings(_write_config(tmp_path, entries=broken)).chain_pem == CRT`.
  S assignments and effects `b'\n'.join`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_resolver_that_cannot_serve_dot_is_a_clear_error** (line 116) `(tmp_path: Path, kwargs: dict[str, Any], message: str) → None`.
  Fixture domain `pytest.mark.parametrize(('kwargs', 'message'), [pytest.param({'unbound': False}, 'unbound/sslcertref is empty', id='no-unbound-section'), pytest.param({'certref': None}, 'unbound/sslcertref is empty', id='no-certref'), pytest.param({'certref': ''}, 'unbound/sslcertref is empty', id='empty-certref'), pytest.param({'certref': 'nope'}, "no <cert> with refid 'nope'", id='wrong-refid'), pytest.param({'entries': ''}, f"no <cert> with refid '{REFID}'", id='no-certs-at-all'), pytest.param({'entries': cert_element(REFID, None, b64(KEY))}, 'has no crt', id='no-crt'), pytest.param({'entries': cert_element(REFID, '', b64(KEY))}, 'has no crt', id='empty-crt'), pytest.param({'entries': cert_element(REFID, b64(CRT), None)}, 'has no prv', id='no-prv'), pytest.param({'entries': cert_element(REFID, '!!not base64!!', b64(KEY))}, 'crt .*not valid base64', id='bad-crt'), pytest.param({'entries': cert_element(REFID, b64(CRT), 'QUJD=Z')}, 'prv .*not valid base64', id='bad-prv'), pytest.param({'entries': cert_element(REFID, b64(CRT), b64(KEY), caref='ca1') + ca_element('ca1', '%%%')}, 'ca1.*not valid base64', id='bad-ca-crt')])`.
  Observable checks or exceptions `str(path) in str(error.value)`, `pytest.raises(pfsense_dot.DotConfigError, match=message)`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_the_resolvers_own_dot_switch_does_not_decide_whether_dot_is_served** (line 126) `(tmp_path: Path) → None`.
  Observable checks or exceptions `'<enablessl' not in without_switch.read_text(encoding='utf-8')`, `'<enablessl' in with_switch.read_text(encoding='utf-8')`, `settings == pfsense_dot.read_settings(with_switch)`, `(settings.port, settings.chain_pem, settings.key_pem) == (8853, CRT, KEY)`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_missing_or_malformed_config_is_a_clear_error** (line 140) `(tmp_path: Path) → None`.
  Observable checks or exceptions `pytest.raises(pfsense_dot.DotConfigError, match=re.escape(str(tmp_path / 'absent.xml')))`, `pytest.raises(pfsense_dot.DotConfigError, match='not well-formed XML')`.
  S assignments and effects `broken.write_text`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_the_context_is_loaded_from_private_files_that_do_not_outlive_it** (line 152) `(certificate: tuple[bytes, bytes], monkeypatch: pytest.MonkeyPatch) → None`.
  B/D switch on `paths`.
  Observable checks or exceptions `seen == [(448, 384, 384)]`, `[p.exists() for p in paths] == [False, False] and (not paths[0].parent.exists())`, `context.minimum_version == ssl.TLSVersion.TLSv1_2`, `context.protocol == ssl.PROTOCOL_TLS_SERVER`.
  S assignments and effects `monkeypatch.setattr`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_the_context_is_loaded_from_private_files_that_do_not_outlive_it.spy** (line 159) `(self: ssl.SSLContext, certfile: Any, keyfile: Any=None, password: Any=None) → None`.
  Caller sites test_privilege_drop.py:82, test_privilege_drop.py:83.
  B/D switch on `(cert.parent, cert, key)`.
  S assignments and effects `paths.extend`, `seen.append`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **test_a_certificate_that_does_not_load_is_a_clear_error** (line 173) `(certificate: tuple[bytes, bytes]) → None`.
  Observable checks or exceptions `pytest.raises(pfsense_dot.DotConfigError, match='cannot load')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_the_temporary_key_files_are_gone_after_a_failed_load** (line 183) `(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, key_kind: str) → None`.
  Fixture domain `pytest.mark.parametrize('key_kind', ['garbage', 'encrypted'])`.
  B/D switch on `key_kind == 'encrypted'`, `names`, `during_load`.
  Observable checks or exceptions `b'ENCRYPTED' in settings.key_pem`, `[[name.startswith('pfb-dot-') for name in names] for names in during_load] == [[True]]`, `list(scratch.iterdir()) == []`, `pytest.raises(pfsense_dot.DotConfigError)`.
  S assignments and effects `monkeypatch.setattr`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_the_temporary_key_files_are_gone_after_a_failed_load.refuse** (line 199) `() → bytes`.
  Observable checks or exceptions `OSError('passphrase required')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_the_temporary_key_files_are_gone_after_a_failed_load.spy** (line 202) `(self: ssl.SSLContext, certfile: Any, keyfile: Any=None, password: Any=None) → None`.
  Caller sites test_privilege_drop.py:82, test_privilege_drop.py:83.
  B/D switch on `password is not None`, `scratch.iterdir()`.
  S assignments and effects `during_load.append`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address** (line 216) `(module_dir: Path, tmp_path: Path, certificate: tuple[bytes, bytes], monkeypatch: pytest.MonkeyPatch) → None`.
  B/D switch on `dnswire.parse(blocked).answers`.
  Observable checks or exceptions `dot == ('127.0.0.1', port) and plain[1] != port`, `[(rr.name, rr.rtype, rr.rdata) for rr in dnswire.parse(blocked).answers] == [(BLOCKED, 1, VIP4)]`, `headers_after_block == []`, `allowed == FakeUnbound(ZONE).answer(build_query(ALLOWED))`, `client[0] == '127.0.0.5'`, `headers == [proxyv2.header(client, dot, tcp=True)]`.
  S assignments and effects `trust.write_bytes`, `monkeypatch.setattr`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address.boot_without_log_files** (line 230) `(directory: str) → Any`.
  Outputs `module`.
  S assignments and effects `monkeypatch.setattr`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address.scenario** (line 237) `() → tuple[Any, ...]`.
  Outputs `(plain, dot, blocked, headers_after_block, allowed, client, list(upstream.headers))`.
  S assignments and effects `stop.set`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_tls_1_2_and_1_3_clients_are_both_served** (line 268) `(booted: Any, tmp_path: Path, certificate: tuple[bytes, bytes], max_version: Any, negotiated: str) → None`.
  Fixture domain `pytest.mark.parametrize(('max_version', 'negotiated'), [(ssl.TLSVersion.TLSv1_2, 'TLSv1.2'), (None, 'TLSv1.3')], ids=['tls1.2', 'tls1.3'])`.
  Observable checks or exceptions `(dnswire.parse(reply).rcode, version) == (0, negotiated)`.
  S assignments and effects `trust.write_bytes`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_tls_1_2_and_1_3_clients_are_both_served.scenario** (line 275) `() → tuple[bytes, str]`.
  Outputs `(reply, version)`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_cli_dot_options_default_to_off_and_pfsenses_config_path** (line 293) `() → None`.
  Observable checks or exceptions `(args.dot, args.pfsense_config) == (False, '/cf/conf/config.xml')`, `(args.dot, args.pfsense_config) == (True, '/tmp/c.xml')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_an_encrypted_private_key_is_refused_without_prompting_and_plain_dns_keeps_serving** (line 300) `(module_dir: Path, tmp_path: Path) → None`.
  B/D switch on `(match := re.search('listening on 127\\.0\\.0\\.1:(\\d+)', line))`, `port is not None`, `child.poll() is None`, `child.stderr`, `text.splitlines()`, `'passphrase' in line`, `'listening on' in line`.
  Observable checks or exceptions `b'ENCRYPTED' in key`, `child.stderr is not None`, `(status, answered) == (0, 1)`, `error.startswith('pfb_dns_proxy error: DNS over TLS is off, serving plain DNS only: ')`, `'(DoT)' not in listening`, `'Enter PEM pass phrase' not in text and 'Traceback' not in text`.
  S assignments and effects `watchdog.start`, `seen.append`, `client.sendto`, `seen.extend`, `watchdog.cancel`, `''.join`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

### tests/dns_proxy/test_dnswire.py

Compared the byte fixtures and truncation tests to each length check, compression pointer and RR layout. Known types outside the small display table use numeric names.

- **_hdr** (line 15) `(qd: int=0, an: int=0, ns: int=0, ar: int=0, *, flags: int=33152, qid: int=43981) → bytes`.
  Caller sites test_hostile.py:51, test_hostile.py:62, test_hostile.py:67, test_hostile.py:103.
  Outputs `struct.pack('!HHHHHH', qid, flags, qd, an, ns, ar)`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_rr** (line 19) `(owner: bytes, rtype: int, rdata: bytes, ttl: int=60) → bytes`.
  Caller sites test_dnswire.py:78, test_dnswire.py:79, test_dnswire.py:80, test_dnswire.py:91.
  Outputs `owner + struct.pack('!HHIH', rtype, IN, ttl, len(rdata)) + rdata`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_response** (line 23) `() → bytes`.
  Caller sites test_dnswire.py:57, test_dnswire.py:164, test_dnswire.py:161.
  Outputs `dnswire.encode(message)`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_encode_query_matches_hand_built_bytes** (line 44) `() → None`.
  Observable checks or exceptions `dnswire.encode(message) == _hdr(1, flags=256) + WWW + b'\x00\x01\x00\x01'`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_parse_hand_built_query** (line 49) `() → None`.
  Observable checks or exceptions `(message.id, message.flags, message.rcode, message.opcode) == (43981, 256, 0, 0)`, `message.questions == [Question('www.example.com.', dnswire.TYPE_AAAA, IN)]`, `message.answers == message.authority == message.additional == []`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_response_round_trips_and_compresses_owner_names** (line 56) `() → None`.
  B/D switch on `message.answers`.
  Observable checks or exceptions `wire.count(b'\xc0\x0c') == 4`, `b'\xc0\x10' in wire`, `[rr.rtype for rr in message.answers] == [dnswire.TYPE_A, dnswire.TYPE_AAAA, dnswire.TYPE_CNAME, dnswire.TYPE_TXT]`, `message.answers[0] == RR('www.example.com.', dnswire.TYPE_A, IN, 300, bytes([192, 0, 2, 1]))`, `message.answers[2].rdata == b'\x06target\x07example\x03com\x00'`, `message.answers[3].rdata == b'\x0bhello world'`, `message.authority[0].rtype == dnswire.TYPE_SOA`, `dnswire.encode(message) == wire`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_parse_expands_compression_pointers_inside_rdata** (line 75) `() → None`.
  B/D switch on `message.answers`.
  Observable checks or exceptions `[rr.rdata for rr in message.answers] == [b'\x03www\x07example\x00', struct.pack('!H', 10) + b'\x04mail\x07example\x00', b'\x02ns\x07example\x00\x05admin\x07example\x00' + struct.pack('!IIIII', 1, 2, 3, 4, 5)]`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_parse_keeps_rdata_of_types_that_may_not_be_compressed** (line 89) `() → None`.
  Observable checks or exceptions `message.answers[0].rdata == srv`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_parse_ignores_bytes_after_the_last_record** (line 95) `() → None`.
  Observable checks or exceptions `len(message.questions) == 1`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_names_round_trip_escaped_labels** (line 100) `() → None`.
  Observable checks or exceptions `dnswire.encode_name('a\\.b.example.') == wire`, `message.questions[0].name == 'a\\.b.example.'`, `nonprintable.questions[0].name == '\\001.'`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_opt_record_marks_edns_and_carries_the_do_bit** (line 109) `() → None`.
  Observable checks or exceptions `(opt.name, opt.rtype, opt.rclass, opt.ttl, opt.rdata) == ('.', dnswire.TYPE_OPT, 1232, 32768, b'')`, `dnswire.parse(wire).additional == [opt]`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_rr_from_text_builds_the_wire_rdata** (line 133) `(text: str, rtype: int, rdata: bytes) → None`.
  Fixture domain `pytest.mark.parametrize(('text', 'rtype', 'rdata'), [('x.example. 3600 IN A 10.10.10.1', dnswire.TYPE_A, bytes([10, 10, 10, 1])), ('x.example. 3600 IN AAAA ::1', dnswire.TYPE_AAAA, bytes(15) + b'\x01'), ('x.example. 3600 IN CNAME y.example.', dnswire.TYPE_CNAME, b'\x01y\x07example\x00'), ('python_control. 0 IN TXT "Not authorized! [ a b ]"', dnswire.TYPE_TXT, b'\x17Not authorized! [ a b ]'), ('blocked.example. 3600 IN SOA pfb.invalid. nobody.invalid. 1 3600 1200 604800 3600', dnswire.TYPE_SOA, b'\x03pfb\x07invalid\x00\x06nobody\x07invalid\x00' + struct.pack('!IIIII', 1, 3600, 1200, 604800, 3600))])`.
  Observable checks or exceptions `(rr.name, rr.rtype, rr.rclass, rr.rdata) == (text.split()[0], rtype, IN, rdata)`, `rr.ttl == int(text.split()[1])`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_rr_from_text_rejects_what_it_cannot_encode** (line 153) `(text: str) → None`.
  Fixture domain `pytest.mark.parametrize('text', ['x.example. 60 IN MX 10 mail.example.', 'x.example. 60 IN A', 'x.example. 60 IN A 999.1.1.1', 'x.example. 60 IN AAAA 10.0.0.1', 'x.example. 60 CH A 10.0.0.1', 'x.example. sixty IN A 10.0.0.1', 'x.example. 60 IN TXT "unterminated', 'x.example. 60 IN TXT ' + '"' + 'a' * 256 + '"', 'x.example. 60 IN SOA only.three. fields.here.'])`.
  Observable checks or exceptions `pytest.raises(ValueError)`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_every_truncation_of_a_valid_response_is_rejected** (line 162) `(cut: int) → None`.
  Fixture domain `pytest.mark.parametrize('cut', range(len(_response())))`.
  Observable checks or exceptions `pytest.raises(WireError)`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_pointer_to_itself_is_rejected** (line 167) `() → None`.
  Observable checks or exceptions `pytest.raises(WireError, match='backwards')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_forward_pointer_is_rejected** (line 172) `() → None`.
  Observable checks or exceptions `pytest.raises(WireError, match='backwards')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_two_pointers_aimed_at_each_other_are_rejected** (line 177) `() → None`.
  Observable checks or exceptions `pytest.raises(WireError)`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_truncated_pointer_is_rejected** (line 184) `() → None`.
  Observable checks or exceptions `pytest.raises(WireError)`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_label_longer_than_63_or_reserved_type_is_rejected** (line 190) `(length_octet: int) → None`.
  Fixture domain `pytest.mark.parametrize('length_octet', [64, 65, 128, 191])`.
  Observable checks or exceptions `pytest.raises(WireError, match='reserved')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_encoding_a_label_longer_than_63_is_rejected** (line 197) `() → None`.
  Observable checks or exceptions `pytest.raises(ValueError, match='label')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_name_of_255_octets_is_accepted_and_256_is_not** (line 202) `() → None`.
  Observable checks or exceptions `dnswire.parse(_hdr(1) + longest + b'\x00\x01\x00\x01').questions[0].name == 'a.' * 127`, `pytest.raises(WireError, match='255')`, `pytest.raises(ValueError, match='255')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_empty_label_in_the_middle_of_a_name_is_rejected** (line 211) `() → None`.
  Observable checks or exceptions `pytest.raises(ValueError)`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_question_count_zero_parses_to_no_questions** (line 216) `() → None`.
  Observable checks or exceptions `message.questions == []`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_header_counts_larger_than_the_packet_are_rejected_before_parsing** (line 221) `() → None`.
  Observable checks or exceptions `pytest.raises(WireError, match='count')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_header_shorter_than_twelve_bytes_is_rejected** (line 226) `() → None`.
  Observable checks or exceptions `pytest.raises(WireError, match='header')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_rdlength_beyond_the_packet_is_rejected** (line 231) `() → None`.
  Observable checks or exceptions `pytest.raises(WireError, match='rdata')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_name_inside_rdata_that_runs_past_rdlength_is_rejected** (line 237) `() → None`.
  Observable checks or exceptions `pytest.raises(WireError, match='rdata')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

### tests/dns_proxy/test_connection_limits.py

Compared listener parameters, queues signaling handler completion, rejection predicates and raw TLS reads with the admission and cleanup branches.

- **WatchedFrontend.__init__** (line 36) `(self, *args: Any, **kwargs: Any) → None`.
  S assignments and effects `self.finished: asyncio.Queue[None] = asyncio.Queue()`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **WatchedFrontend._tcp_client** (line 40) `(self, *args: Any, **kwargs: Any) → None`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **Listener.start** (line 53) `(self, frontend: pfb_dns_proxy.Frontend) → tuple[str, int]`.
  Caller sites test_privilege_drop.py:216, test_integration_unbound.py:114, test_dot.py:319, test_connection_limits.py:197.
  B/D switch on `self.tls`.
  Outputs `server`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **Listener.connect** (line 60) `(self, server: tuple[str, int]) → Connection`.
  Caller sites test_connection_limits.py:110, test_connection_limits.py:127, test_connection_limits.py:157, test_connection_limits.py:258.
  B/D switch on `self.tls`.
  Outputs `await open_dot(server, self.trust)`, `await asyncio.wait_for(asyncio.open_connection(*server), WATCHDOG)`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **_listener** (line 66) `(tls: bool, directory: Path, certificate: tuple[bytes, bytes]) → Listener`.
  Caller sites test_connection_limits.py:75, test_connection_limits.py:80.
  Outputs `Listener(tls, trust, pfsense_dot.server_context(pfsense_dot.DotSettings(853, crt, key)))`.
  S assignments and effects `trust.write_bytes`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **listener** (line 74) `(request: pytest.FixtureRequest, tmp_path: Path, certificate: tuple[bytes, bytes]) → Listener`.
  Fixture domain `pytest.fixture(params=[False, True], ids=['tcp', 'dot'])`.
  Outputs `_listener(request.param, tmp_path, certificate)`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **dot_listener** (line 79) `(tmp_path: Path, certificate: tuple[bytes, bytes]) → Listener`.
  Outputs `_listener(True, tmp_path, certificate)`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_framed** (line 83) `(wire: bytes) → bytes`.
  Caller sites test_no_module.py:183, test_connection_limits.py:89, test_connection_limits.py:164.
  Outputs `struct.pack('!H', len(wire)) + wire`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_ask** (line 87) `(connection: Connection, qid: int, name: str=ALLOWED) → dnswire.Message`.
  Caller sites test_connection_limits.py:111, test_connection_limits.py:202, test_connection_limits.py:263, test_connection_limits.py:372.
  Outputs `dnswire.parse(await asyncio.wait_for(reader.readexactly(size), WATCHDOG))`.
  S assignments and effects `writer.write`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_until_closed** (line 95) `(reader: asyncio.StreamReader) → bytes`.
  Caller sites test_connection_limits.py:145, test_connection_limits.py:165, test_connection_limits.py:261, test_connection_limits.py:370.
  B/D switch on `(chunk := (await asyncio.wait_for(reader.read(65536), WATCHDOG)))`, `TimeoutError`, `(ConnectionError, ssl.SSLError)`.
  Outputs `sent`.
  Observable checks or exceptions `pytest.fail(f'the server left the connection open; it had sent {len(sent)} bytes: {sent[:32]!r}')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **_served** (line 108) `(listener: Listener, server: tuple[str, int], qid: int) → Connection`.
  Caller sites test_connection_limits.py:198, test_connection_limits.py:205, test_connection_limits.py:233, test_connection_limits.py:325.
  Outputs `connection`.
  Observable checks or exceptions `(reply.id, reply.rcode) == (qid, 0)`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **_slot_freed** (line 116) `(frontend: WatchedFrontend) → None`.
  Caller sites test_connection_limits.py:168, test_connection_limits.py:371.
  B/D switch on `TimeoutError`.
  Observable checks or exceptions `pytest.fail('no TCP/DoT client handler finished: a slot was never freed, or the handler never ran')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **_handshake_outcome** (line 124) `(listener: Listener, server: tuple[str, int]) → str`.
  Caller sites test_connection_limits.py:327, test_connection_limits.py:345.
  B/D switch on `(ConnectionError, ssl.SSLError)`.
  Outputs `'refused during the handshake'`, `'completed a TLS session'`.
  S assignments and effects `writer.close`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **_hello_answer** (line 134) `(server: tuple[str, int]) → bytes`.
  Caller sites test_connection_limits.py:328.
  B/D switch on `ssl.SSLWantReadError`.
  Outputs `await _until_closed(reader)`.
  S assignments and effects `writer.write`, `writer.close`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **_turned_away** (line 150) `(listener: Listener, server: tuple[str, int], frontend: WatchedFrontend) → bytes`.
  Caller sites test_connection_limits.py:200, test_connection_limits.py:234, test_connection_limits.py:235, test_connection_limits.py:260.
  B/D switch on `(ConnectionError, ssl.SSLError)`.
  Outputs `sent`.
  Observable checks or exceptions `listener.tls`, `not listener.tls`.
  S assignments and effects `writer.write`, `writer.close`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **_tracebacks_logged** (line 175) `(caplog: pytest.LogCaptureFixture, stderr: str) → list[str]`.
  Caller sites test_connection_limits.py:409, test_connection_limits.py:438, test_connection_limits.py:447.
  B/D switch on `caplog.records`, `stderr.splitlines()`, `r.exc_info or TRACEBACK_HEADER in r.getMessage()`, `TRACEBACK_HEADER in line`.
  Outputs `records + [line for line in stderr.splitlines() if TRACEBACK_HEADER in line]`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **_overload_lines** (line 181) `(warnings: list[object]) → list[str]`.
  Caller sites test_connection_limits.py:217, test_connection_limits.py:218, test_connection_limits.py:236.
  B/D switch on `warnings`, `'TCP client limit' in str(line)`.
  Outputs `[str(line) for line in warnings if 'TCP client limit' in str(line)]`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **test_connections_beyond_the_cap_are_closed_unread_and_the_others_keep_working** (line 188) `(booted: Booted, listener: Listener, monkeypatch: pytest.MonkeyPatch) → None`.
  Observable checks or exceptions `turned_away == [b'', b'']`, `upstream_connections == 2`, `kept == (3, 0)`, `len(_overload_lines(warnings)) == 1`, `'TCP client limit of 2' in _overload_lines(warnings)[0]`.
  S assignments and effects `monkeypatch.setattr`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_connections_beyond_the_cap_are_closed_unread_and_the_others_keep_working.scenario** (line 194) `() → tuple[list[bytes], int, tuple[int, int]]`.
  B/D switch on `held`, `(1, 2)`, `range(2)`.
  Outputs `(turned_away, upstream_connections, (kept.id, kept.rcode))`.
  S assignments and effects `listener.start`, `held[0][1].close`, `reused[1].close`, `writer.close`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **test_a_new_overload_after_the_clients_drained_is_logged_again** (line 221) `(booted: Booted, listener: Listener, monkeypatch: pytest.MonkeyPatch) → None`.
  Observable checks or exceptions `asyncio.run(scenario()) == [1, 2]`.
  S assignments and effects `monkeypatch.setattr`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_new_overload_after_the_clients_drained_is_logged_again.scenario** (line 227) `() → list[int]`.
  B/D switch on `(1, 2)`.
  Outputs `lines_after_burst`.
  S assignments and effects `listener.start`, `lines_after_burst.append`, `held[1].close`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **test_the_default_idle_timeout_is_30_seconds** (line 245) `() → None`.
  Observable checks or exceptions `pfb_dns_proxy.TCP_IDLE_TIMEOUT == 30.0`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_client_that_sends_nothing_holds_its_slot_only_until_the_idle_timeout** (line 250) `(booted: Booted, listener: Listener, monkeypatch: pytest.MonkeyPatch) → None`.
  Observable checks or exceptions `(over_cap, silent_sent) == (b'', b'')`, `reply == (5, 0)`.
  S assignments and effects `monkeypatch.setattr`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_client_that_sends_nothing_holds_its_slot_only_until_the_idle_timeout.scenario** (line 255) `() → tuple[bytes, bytes, tuple[int, int]]`.
  Outputs `(over_cap, silent_sent, (reply.id, reply.rcode))`.
  S assignments and effects `listener.start`, `silent_writer.close`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_the_tcp_cap_does_not_limit_udp** (line 274) `(booted: Booted) → None`.
  Observable checks or exceptions `(reply.id, reply.rcode, len(reply.answers)) == (6, 0, 1)`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_the_tcp_cap_does_not_limit_udp.scenario** (line 275) `() → bytes`.
  Outputs `(await udp_exchange(server, build_query(BLOCKED, qid=6)))[0]`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_ResetBeforeTheHandlerRan.__init__** (line 290) `(self) → None`.
  S assignments and effects `self.closed = False`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_ResetBeforeTheHandlerRan.get_extra_info** (line 293) `(self, name: str, default: object=None) → object`.
  Caller sites test_hostile.py:214, test_hostile.py:363, frontend_helpers.py:255, frontend_helpers.py:270.
  Outputs `default`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_ResetBeforeTheHandlerRan.close** (line 296) `(self) → None`.
  S assignments and effects `self.closed = True`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_a_connection_that_is_gone_before_its_handler_runs_does_not_keep_a_slot** (line 300) `(booted: Booted) → None`.
  B/D switch on `range(3)`, `writers`.
  Observable checks or exceptions `[writer.closed for writer in writers] == [True, True, True]`, `frontend._clients == set()`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_connection_that_is_gone_before_its_handler_runs_does_not_keep_a_slot.scenario** (line 304) `() → None`.
  B/D switch on `writers`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **test_a_dot_client_over_the_cap_is_refused_during_its_handshake_and_sent_no_handshake_bytes** (line 316) `(booted: Booted, dot_listener: Listener, monkeypatch: pytest.MonkeyPatch) → None`.
  Observable checks or exceptions `asyncio.run(scenario()) == ('refused during the handshake', b'', 2)`.
  S assignments and effects `monkeypatch.setattr`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_dot_client_over_the_cap_is_refused_during_its_handshake_and_sent_no_handshake_bytes.scenario** (line 321) `() → tuple[str, bytes, int]`.
  B/D switch on `held`, `(1, 2)`.
  Outputs `(outcome, answer, len(upstream.headers))`.
  S assignments and effects `dot_listener.start`, `writer.close`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **test_a_dot_client_still_in_its_handshake_holds_a_slot** (line 338) `(booted: Booted, dot_listener: Listener) → None`.
  Observable checks or exceptions `asyncio.run(scenario()) == 'refused during the handshake'`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_dot_client_still_in_its_handshake_holds_a_slot.scenario** (line 339) `() → str`.
  Outputs `await _handshake_outcome(dot_listener, server)`.
  S assignments and effects `dot_listener.start`, `stalled.close`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_the_default_handshake_deadline_is_10_seconds** (line 356) `() → None`.
  Observable checks or exceptions `pfb_dns_proxy.TLS_HANDSHAKE_TIMEOUT == 10.0`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_dot_client_that_never_sends_a_hello_is_disconnected_at_the_handshake_timeout_and_its_slot_is_freed** (line 360) `(booted: Booted, dot_listener: Listener, monkeypatch: pytest.MonkeyPatch) → None`.
  Observable checks or exceptions `asyncio.run(scenario()) == (b'', (5, 0))`.
  S assignments and effects `monkeypatch.setattr`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_dot_client_that_never_sends_a_hello_is_disconnected_at_the_handshake_timeout_and_its_slot_is_freed.scenario** (line 365) `() → tuple[bytes, tuple[int, int]]`.
  Outputs `(sent, (reply.id, reply.rcode))`.
  S assignments and effects `dot_listener.start`, `writer.close`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **test_a_non_tls_client_is_dropped_without_a_traceback_and_the_next_client_is_served** (line 381) `(booted: Booted, certificate: tuple[bytes, bytes], tmp_path: Path, caplog: pytest.LogCaptureFixture, capfd: pytest.CaptureFixture[str]) → None`.
  Observable checks or exceptions `sent == b'' or sent[0] == 21`, `dnswire.parse(reply).id == 8`, `_tracebacks_logged(caplog, capfd.readouterr().err) == []`.
  S assignments and effects `trust.write_bytes`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_a_non_tls_client_is_dropped_without_a_traceback_and_the_next_client_is_served.scenario** (line 392) `() → tuple[bytes, bytes]`.
  Outputs `(sent, reply)`.
  S assignments and effects `writer.write`, `writer.close`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_a_real_traceback** (line 415) `() → str`.
  Caller sites test_connection_limits.py:427.
  B/D switch on `RuntimeError`.
  Outputs `traceback.format_exc()`.
  Observable checks or exceptions `RuntimeError('boom')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_the_traceback_predicate_flags_a_log_that_has_one** (line 423) `(channel: str, caplog: pytest.LogCaptureFixture, capfd: pytest.CaptureFixture[str]) → None`.
  Fixture domain `pytest.mark.parametrize('channel', ['log-text', 'log-exc-info', 'stderr-via-shim'])`.
  B/D switch on `channel == 'log-text'`, `channel == 'log-exc-info'`, `RuntimeError`.
  Observable checks or exceptions `TRACEBACK_HEADER in text`, `_tracebacks_logged(caplog, capfd.readouterr().err) != []`, `RuntimeError('boom')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **test_the_traceback_predicate_passes_a_log_without_one** (line 441) `(caplog: pytest.LogCaptureFixture, capfd: pytest.CaptureFixture[str]) → None`.
  Observable checks or exceptions `_tracebacks_logged(caplog, capfd.readouterr().err) == []`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

### tests/dns_proxy/hang_guard.py

Pytest consumes the generator around a test. SIGALRM state is process-wide. Several proxy operations explicitly catch TimeoutError.

- **hang_guard** (line 19) `() → Iterator[None]`.
  Fixture domain `pytest.fixture(autouse=True)`.
  Outputs `None`.
  B/D/U/S qualified by candidate 7, 8 above. Other branches are delimited by the conditions and effects listed. E new test or helper with no predecessor.

- **hang_guard.on_alarm** (line 22) `(_signum: int, _frame: FrameType &#124; None) → None`.
  Observable checks or exceptions `TimeoutError(f'test exceeded {seconds:g} s: hung?')`.
  B/D/U/S qualified by candidate 7 above. Other branches are delimited by the conditions and effects listed. E new test or helper with no predecessor.

### tests/dns_proxy/frontend_helpers.py

Compared each helper to its call sites in the test suite, the frontend and the shared fake responder. Socket helpers rely on successful setup before entering several cleanup blocks.

- **build_query** (line 30) `(name: str, qtype: int=dnswire.TYPE_A, *, qid: int=4660, rd: bool=True, edns: bool=False, do: bool=False) → bytes`.
  Caller sites test_upstream_observer.py:431, test_safesearch.py:123, test_safesearch.py:137, test_safesearch.py:148.
  B/D switch on `edns or do`, `rd`.
  Outputs `dnswire.encode(message)`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **_bind_strict** (line 45) `(listen: Sequence[str], port: int, *, udp: bool) → list[pfb_dns_proxy.Listener]`.
  Caller sites frontend_helpers.py:60, frontend_helpers.py:67.
  B/D switch on `listen`, `bound`, `BaseException`.
  Outputs `bound`.
  S assignments and effects `bound.append`, `listener.close`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **serve_plain** (line 58) `(frontend: pfb_dns_proxy.Frontend, listen: Sequence[str], port: int) → list[tuple[str, int]]`.
  Caller sites test_safesearch.py:271, test_no_module.py:129, test_no_module.py:179, test_no_module.py:206.
  Outputs `await frontend.serve_listeners(_bind_strict(listen, port, udp=True))`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **serve_dot** (line 63) `(frontend: pfb_dns_proxy.Frontend, listen: Sequence[str], port: int, context: ssl.SSLContext) → list[tuple[str, int]]`.
  Caller sites test_no_module.py:162, test_integration_unbound.py:366, test_integration_unbound.py:425, test_dot.py:277.
  Outputs `await frontend.serve_listeners(_bind_strict(listen, port, udp=False), context)`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_upstream_reply** (line 87) `(query: dnswire.Message, verdict: UpstreamVerdict) → bytes`.
  Caller sites frontend_helpers.py:118.
  B/D switch on `verdict.ra`, `verdict.aa`, `options or has_opt`, `verdict.answers`, `verdict.ede`, `query.additional`.
  Outputs `dnswire.encode(dnswire.Message(query.id, flags, query.questions, answers, authority, additional))`.
  S assignments and effects `b''.join`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **FakeUnbound.__init__** (line 107) `(self, zone: dict[tuple[str, int], list[str]]) → None`.
  S assignments and effects `self.zone = zone`, `self.verdicts: dict[str, UpstreamVerdict] = {}`, `self.queries: list[bytes] = []`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **FakeUnbound.answer** (line 112) `(self, wire: bytes) → bytes`.
  Caller sites test_safesearch.py:68, test_safesearch.py:78, test_safesearch.py:186, test_no_module.py:115.
  B/D switch on `verdict is not None`, `rrs is not None`, `rrs or []`.
  Outputs `_upstream_reply(query, verdict)`, `dnswire.encode(reply)`.
  S assignments and effects `self.queries.append`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **FakeUnbound.__call__** (line 124) `(self, wire: bytes) → bytes &#124; None`.
  Outputs `self.answer(wire)`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **FakeAuthoritative.__init__** (line 135) `(self, unbound: FakeUnbound, *, delay: float=0.0) → None`.
  S assignments and effects `self.unbound = unbound`, `self.delay = delay`, `self.sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)`, `self.port: int = self.sock.getsockname()[1]`, `self._timers: list[threading.Timer] = []`, `self._wake_read, self._wake_write = socket.socketpair()`, `self._thread = threading.Thread(target=self._serve, daemon=True)`, `self._thread.start`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **FakeAuthoritative._serve** (line 146) `(self) → None`.
  Caller sites test_listen_errors.py:117, test_listen_errors.py:131, test_listen_errors.py:149, test_listen_errors.py:168.
  B/D switch on `True`, `key.fileobj is self._wake_read`, `self.delay`, `selector.select()`.
  Outputs `None`.
  S assignments and effects `self._timers.append`, `timer.start`, `self.sock.sendto`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **FakeAuthoritative.close** (line 163) `(self) → None`.
  B/D switch on `self._timers`, `(self.sock, self._wake_read, self._wake_write)`.
  S assignments and effects `self._thread.join`, `timer.cancel`, `timer.join`, `resource.close`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **split_proxy_header** (line 173) `(data: bytes) → tuple[bytes, bytes]`.
  Caller sites test_hostile.py:345, frontend_helpers.py:229.
  Outputs `(data[:PROXY_FIXED + length], data[PROXY_FIXED + length:])`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **FakeProxyUpstream.__init__** (line 182) `(self, unbound: FakeUnbound, *, silent: bool=False) → None`.
  S assignments and effects `self.unbound = unbound`, `self.silent = silent`, `self.headers: list[bytes] = []`, `self.port = 0`, `self._tcp: asyncio.Server &#124; None = None`, `self._udp: asyncio.DatagramTransport &#124; None = None`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **FakeProxyUpstream.__aenter__** (line 190) `(self) → Self`.
  Outputs `self`.
  S assignments and effects `self._tcp = await asyncio.start_server(self._tcp_client, '127.0.0.1', 0)`, `self.port = self._tcp.sockets[0].getsockname()[1]`, `self._udp = udp`.
  B/D/U/S qualified by candidate 9 above. Other branches are delimited by the conditions and effects listed. E new test or helper with no predecessor.

- **FakeProxyUpstream.__aexit__** (line 198) `(self, *_exc: object) → None`.
  Observable checks or exceptions `self._tcp is not None and self._udp is not None`.
  S assignments and effects `self._udp.close`, `self._tcp.close`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **FakeProxyUpstream._tcp_client** (line 204) `(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) → None`.
  B/D switch on `True`, `asyncio.IncompleteReadError`.
  S assignments and effects `self.headers.append`, `writer.write`, `writer.close`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **_UdpUpstream.__init__** (line 221) `(self, owner: FakeProxyUpstream) → None`.
  S assignments and effects `self.owner = owner`, `self.transport: asyncio.DatagramTransport &#124; None = None`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_UdpUpstream.connection_made** (line 225) `(self, transport: asyncio.BaseTransport) → None`.
  S assignments and effects `self.transport = transport`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_UdpUpstream.datagram_received** (line 228) `(self, data: bytes, addr: tuple[str, int]) → None`.
  B/D switch on `not self.owner.silent and self.transport is not None`.
  S assignments and effects `self.owner.headers.append`, `self.transport.sendto`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **_OneReply.__init__** (line 236) `(self, result: asyncio.Future[bytes]) → None`.
  S assignments and effects `self.result = result`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **_OneReply.datagram_received** (line 239) `(self, data: bytes, addr: tuple[str, int]) → None`.
  B/D switch on `not self.result.done()`.
  S assignments and effects `self.result.set_result`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **udp_exchange** (line 244) `(server: tuple[str, int], wire: bytes, *, source: str='127.0.0.1') → tuple[bytes, tuple[str, int]]`.
  Caller sites test_upstream_observer.py:431, test_safesearch.py:273, test_privilege_drop.py:263, test_no_module.py:132.
  Outputs `(await asyncio.wait_for(result, WATCHDOG), transport.get_extra_info('sockname')[:2])`.
  S assignments and effects `transport.sendto`, `transport.close`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **tcp_exchange** (line 260) `(server: tuple[str, int], wire: bytes, *, source: str='127.0.0.1') → tuple[bytes, tuple[str, int]]`.
  Caller sites test_safesearch.py:276, test_no_module.py:133, test_integration_unbound.py:279, test_integration_unbound.py:294.
  Outputs `(reply, writer.get_extra_info('sockname')[:2])`.
  S assignments and effects `writer.write`, `writer.close`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **udp_concurrent** (line 275) `(server: tuple[str, int], queries: list[tuple[str, bytes]]) → list[bytes]`.
  B/D switch on `zip(transports, queries, strict=True)`, `transports`, `queries`, `zip(queries, results, strict=True)`.
  Outputs `list(await asyncio.wait_for(asyncio.gather(*results), WATCHDOG))`.
  S assignments and effects `transport.sendto`, `transport.close`.
  B/D/U/S qualified by candidate 11 above. Other branches are delimited by the conditions and effects listed. E new test or helper with no predecessor.

- **tcp_concurrent** (line 295) `(server: tuple[str, int], queries: list[tuple[str, bytes]]) → list[bytes]`.
  B/D switch on `zip(connections, queries, strict=True)`, `connections`, `queries`.
  Outputs `list(await asyncio.wait_for(asyncio.gather(*(read_reply(reader) for reader, _ in connections)), WATCHDOG))`.
  S assignments and effects `writer.write`, `writer.close`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **tcp_concurrent.read_reply** (line 305) `(reader: asyncio.StreamReader) → bytes`.
  Caller sites frontend_helpers.py:313.
  Outputs `await reader.readexactly(size)`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **running_proxy** (line 321) `(argv: Sequence[str], *, interpreter: str=sys.executable, cwd: Path &#124; None=None) → Iterator[tuple[subprocess.Popen[str], int]]`.
  Caller sites test_privilege_drop.py:262, test_no_module.py:314, test_integration_unbound.py:442.
  B/D switch on `(match := re.search('listening on 127\\.0\\.0\\.1:(\\d+)', line))`, `child.poll() is None`, `child.stderr is not None`, `child.stderr`.
  Outputs `(child, port)`.
  Observable checks or exceptions `child.stderr is not None`, `port is not None`, `child.wait(timeout=WATCHDOG) == 0`.
  S assignments and effects `watchdog.start`, `seen.append`, `''.join`, `watchdog.cancel`, `child.stderr.close`.
  B/D/U/S qualified by candidate 12 above. Other branches are delimited by the conditions and effects listed. E new test or helper with no predecessor.

### tests/dns_proxy/frontend_constants.py

The log condition synchronizes append and predicate evaluation. wait_for returns a snapshot under the same lock.

- **LogFeed.__init__** (line 60) `(self) → None`.
  S assignments and effects `self._cond = threading.Condition()`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **LogFeed.append** (line 64) `(self, item: tuple[str, str]) → None`.
  Caller sites test_unbound_shim.py:226, test_unbound_shim.py:241, test_unbound_shim.py:252, test_unbound_shim.py:260.
  S assignments and effects `super().append`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **LogFeed.wait_for** (line 69) `(self, done: Callable[[list[tuple[str, str]]], bool], timeout: float=10.0) → list[tuple[str, str]]`.
  Caller sites test_upstream_observer.py:410, test_unbound_clause_shape.py:101, test_privilege_drop.py:100, test_privilege_drop.py:103.
  B/D switch on `not self._cond.wait_for(lambda: done(self), timeout)`.
  Outputs `list(self)`.
  Observable checks or exceptions `AssertionError(f'STUCK: the expected log line never came; saw {list(self)!r}')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

### tests/dns_proxy/dot_helpers.py

The helpers produce config XML, OpenSSL identities and independent client TLS contexts for test_dot and test_connection_limits. XML fields come from fixture literals.

- **free_port** (line 23) `() → int`.
  Caller sites test_privilege_drop.py:59, test_privilege_drop.py:213, test_privilege_drop.py:260, test_no_module.py:311.
  Outputs `probe.getsockname()[1]`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **make_certificate** (line 29) `(directory: Path, name: str='server', *, passphrase: str &#124; None=None) → tuple[bytes, bytes]`.
  Caller sites test_integration_unbound.py:356, test_integration_unbound.py:415, test_dot.py:192, test_dot.py:305.
  B/D switch on `shutil.which('openssl') is None`, `passphrase`.
  Outputs `(cert.read_bytes(), key.read_bytes())`.
  Observable checks or exceptions `pytest.fail('the openssl CLI is required for the DoT tests (this must fail, not skip): &#96;openssl&#96; not found')`.
  B/D hold for the explicit fixture observations above. U assumed outside those fixtures. S covers the stated effects and checked outputs. E new test or helper with no predecessor.

- **b64** (line 49) `(data: bytes) → str`.
  Caller sites test_privilege_drop.py:58, test_listen_errors.py:96, test_integration_unbound.py:360, test_integration_unbound.py:419.
  Outputs `base64.b64encode(data).decode()`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **cert_element** (line 53) `(refid: str, crt: str &#124; None, prv: str &#124; None, caref: str &#124; None=None) → str`.
  Caller sites test_privilege_drop.py:58, test_listen_errors.py:96, test_integration_unbound.py:360, test_integration_unbound.py:419.
  B/D switch on `caref`, `crt is not None`, `prv is not None`.
  Outputs `'<cert>' + ''.join(parts) + '</cert>'`.
  S assignments and effects `''.join`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **ca_element** (line 62) `(refid: str, crt: str, caref: str &#124; None=None) → str`.
  Caller sites test_dot.py:77, test_dot.py:78, test_dot.py:85, test_dot.py:110.
  B/D switch on `caref`.
  Outputs `f'<ca><refid>{refid}</refid><descr>CA {refid}</descr>' + (f'<caref>{caref}</caref>' if caref else '') + f'<crt>{crt}</crt></ca>'`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **config_xml** (line 70) `(*, enablessl: bool=True, certref: str &#124; None=REFID, tlsport: object &#124; None=853, entries: str='', unbound: bool=True) → str`.
  Caller sites test_privilege_drop.py:59, test_listen_errors.py:96, test_listen_errors.py:189, test_integration_unbound.py:360.
  B/D switch on `enablessl`, `certref is not None`, `tlsport is not None`, `unbound`.
  Outputs `f'<?xml version="1.0"?>\n<pfsense><version>23.3</version>{section}{entries}</pfsense>\n'`.
  S assignments and effects `''.join`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **dot_exchange** (line 87) `(server: tuple[str, int], wire: bytes, trust: Path, *, source: str='127.0.0.1', max_version: ssl.TLSVersion &#124; None=None) → tuple[bytes, tuple[str, int], str]`.
  Caller sites test_no_module.py:164, test_integration_unbound.py:368, test_integration_unbound.py:369, test_integration_unbound.py:427.
  B/D switch on `max_version is not None`.
  Outputs `(reply, writer.get_extra_info('sockname')[:2], writer.get_extra_info('ssl_object').version())`.
  S assignments and effects `context.maximum_version = max_version`, `writer.write`, `writer.close`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **open_dot** (line 115) `(server: tuple[str, int], trust: Path, *, source: str='127.0.0.1') → tuple[asyncio.StreamReader, asyncio.StreamWriter]`.
  Caller sites test_connection_limits.py:62.
  Outputs `await asyncio.wait_for(asyncio.open_connection(*server, ssl=context, server_hostname='localhost', local_addr=(source, 0)), WATCHDOG)`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

### tests/dns_proxy/conftest.py

Compared fixture setup and teardown with boot, init_standard and the parametrized test callers.

- **module_dir** (line 21) `(tmp_path: Path) → Path`.
  B/D switch on `('pfb_unbound.py', 'pfb_dnsbl_regex_rules.py')`.
  Outputs `tmp_path`.
  S assignments and effects `(tmp_path / 'pfb_py_raw' / 'feed.txt').write_text`, `(tmp_path / 'pfb_py_sources.json').write_text`, `(tmp_path / 'pfb_unbound.ini').write_text`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new test or helper with no predecessor.

- **booted** (line 38) `(module_dir: Path, monkeypatch: pytest.MonkeyPatch) → Iterator[Booted]`.
  Outputs `Booted(module, log)`.
  S assignments and effects `monkeypatch.setattr`, `log.append`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **safesearch_csv** (line 54) `(module_dir: Path) → None`.
  S assignments and effects `(module_dir / 'pfb_py_ss.txt').write_text`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **ss_booted** (line 60) `(safesearch_csv: None, booted: Booted) → Booted`.
  Outputs `booted`.
  B/D/U/S qualified by candidate 13 above. Other branches are delimited by the conditions and effects listed. E new test or helper with no predecessor.

- **bypass_list** (line 66) `(module_dir: Path) → None`.
  S assignments and effects `ini.write_text`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **gp_booted** (line 73) `(bypass_list: None, booted: Booted) → Booted`.
  Outputs `booted`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **forwarding_ini** (line 79) `(module_dir: Path) → None`.
  S assignments and effects `ini.write_text`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **fwd_booted** (line 86) `(forwarding_ini: None, booted: Booted) → Booted`.
  Outputs `booted`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

- **certificate** (line 92) `(tmp_path_factory: pytest.TempPathFactory) → tuple[bytes, bytes]`.
  Fixture domain `pytest.fixture(scope='module')`.
  Outputs `make_certificate(tmp_path_factory.mktemp('dot-cert'))`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new test or helper with no predecessor.

### src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py

Compared constructor, registry, section grouping and teardown with pfb_unbound.py:1526, 2722, 3480, 3835, 3918 and 7312, plus native Unbound 1.22 reference code. No byte-for-byte comparison on pfSense.

- **_log** (line 78) `(level: str, msg: object) → None`.
  Caller sites unbound_shim.py:84, unbound_shim.py:88, unbound_shim.py:92.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **log_info** (line 83) `(msg: object) → None`.
  Caller sites test_unbound_shim.py:75, pfb_dns_proxy.py:751.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **log_warn** (line 87) `(msg: object) → None`.
  Caller sites test_unbound_shim.py:76, test_connection_limits.py:446, pfb_upstream_observer.py:53, pfb_upstream_observer.py:56.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **log_err** (line 91) `(msg: object) → None`.
  Caller sites test_unbound_shim.py:77, test_connection_limits.py:437, unbound_shim.py:355, unbound_shim.py:367.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **_registrar** (line 95) `(kind: str) → Callable[[Callable[..., Any], Any, int], bool]`.
  Outputs `register`.
  B/D/U/S qualified by candidate 14 above. Other branches are delimited by the conditions and effects listed. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **_registrar.register** (line 96) `(callback: Callable[..., Any], env: Any, id: int) → bool`.
  Outputs `True`.
  S assignments and effects `callbacks[kind] = callback`.
  B/D/U/S qualified by candidate 14 above. Other branches are delimited by the conditions and effects listed. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **storeQueryInCache** (line 110) `(qstate: Any, qinfo: Any, msgrep: Any, is_referral: int) → bool`.
  Caller sites test_unbound_shim.py:116.
  Outputs `True`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **invalidateQueryInCache** (line 114) `(qstate: Any, qinfo: Any) → None`.
  Caller sites test_unbound_shim.py:116.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **RRSets.__getitem__** (line 148) `(self, index: Any) → Any`.
  B/D switch on `isinstance(index, int)`, `0 <= index < len(self)`.
  Outputs `super().__getitem__(index) if 0 <= index < len(self) else None`, `super().__getitem__(index)`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **reply_info.__init__** (line 155) `(self, flags: int, rrsets: RRSets, counts: tuple[int, int, int], ttl: int) → None`.
  S assignments and effects `self.flags = flags`, `self.ttl = ttl`, `self.security = sec_status_unchecked`, `self.an_numrrsets, self.ns_numrrsets, self.ar_numrrsets = counts`, `self.rrsets = rrsets`, `self.authoritative = 0`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **reply_info.rrset_count** (line 164) `(self) → int`.
  Outputs `len(self.rrsets)`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **query_info.__init__** (line 169) `(self, qname_str: str, qtype: int, qclass: int=RR_CLASS_IN) → None`.
  S assignments and effects `self.qname_str = qname_str`, `self.qtype = qtype`, `self.qclass = qclass`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **query_info.qname** (line 175) `(self) → bytes`.
  Outputs `dnswire.encode_name(self.qname_str)`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **query_info.qname_list** (line 179) `(self) → list[str]`.
  B/D switch on `dnswire.name_to_labels(self.qname_str)`.
  Outputs `[label.decode('utf-8') for label in dnswire.name_to_labels(self.qname_str)] + ['']`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **query_info.qtype_str** (line 184) `(self) → str`.
  Outputs `dnswire.type_str(self.qtype)`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **query_info.qclass_str** (line 188) `(self) → str`.
  B/D switch on `self.qclass == RR_CLASS_IN`.
  Outputs `'IN' if self.qclass == RR_CLASS_IN else f'CLASS{self.qclass}'`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **_rr_data** (line 192) `(rdata: bytes) → bytes`.
  Caller sites unbound_shim.py:213, unbound_shim.py:223.
  Outputs `struct.pack('!H', len(rdata)) + rdata`.
  B/D/U/S qualified by candidate 15 above. Other branches are delimited by the conditions and effects listed. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **_build_rrsets** (line 196) `(sections: Sequence[Sequence[dnswire.RR]]) → tuple[RRSets, tuple[int, int, int], int]`.
  Caller sites unbound_shim.py:243.
  B/D switch on `rr.rtype == dnswire.TYPE_OPT`, `rr.rtype == dnswire.TYPE_RRSIG and len(rr.rdata) >= 2`, `covered is not None`, `rrset is None`, `sections`, `section`.
  Outputs `(rrsets, (counts[0], counts[1], counts[2]), min(ttls, default=0))`.
  S assignments and effects `covered.entry.data.rrsig_count += 1`, `by_key[owner, rr.rtype, rr.rclass] = rrset`, `data.count += 1`, `ttls.append`, `covered.entry.data.rr_data.append`, `covered.entry.data.rr_ttl.append`, `rrsets.append`, `data.rr_data.insert`, `data.rr_ttl.insert`, `counts.append`.
  B/D/U/S qualified by candidate 16, 17 above. Other branches are delimited by the conditions and effects listed. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **DnsMsg.__init__** (line 233) `(self, qinfo: query_info, flags: int, answer: list[dnswire.RR], authority: list[dnswire.RR], additional: list[dnswire.RR]) → None`.
  B/D switch on `flags & dnswire.AA`.
  S assignments and effects `self.qinfo = qinfo`, `self.answer, self.authority, self.additional = (answer, authority, additional)`, `self.rep = reply_info(flags, rrsets, counts, ttl)`, `self.rep.authoritative = 1 if flags & dnswire.AA else 0`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **DnsMsg.from_message** (line 248) `(cls, message: dnswire.Message, fallback: dnswire.Question &#124; None=None) → DnsMsg`.
  Caller sites test_unbound_shim.py:276, test_unbound_shim.py:290, test_unbound_shim.py:299, pfb_dns_proxy.py:369.
  B/D switch on `message.questions`, `question is None`, `message.additional`, `rr.rtype != dnswire.TYPE_OPT`.
  Outputs `cls(qinfo, message.flags & ~dnswire.CD, message.answers, message.authority, additional)`.
  Observable checks or exceptions `ValueError('reply carries no question')`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **DNSMessage.__init__** (line 260) `(self, rr_name: str, rr_type: int, rr_class: int=RR_CLASS_IN, query_flags: int=0, default_ttl: int=0) → None`.
  S assignments and effects `self.rr_name = rr_name`, `self.rr_type = rr_type`, `self.rr_class = rr_class`, `self.query_flags = query_flags`, `self.default_ttl = default_ttl`, `self.question: list[str] = []`, `self.answer: list[str] = []`, `self.authority: list[str] = []`, `self.additional: list[str] = []`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **DNSMessage.set_return_msg** (line 273) `(self, qstate: Any) → bool`.
  Caller sites test_unbound_shim.py:227, test_unbound_shim.py:242, test_unbound_shim.py:253, test_unbound_shim.py:261.
  B/D switch on `ValueError`, `section`, `(self.answer, self.authority, self.additional)`, `_PKT_WIRE`, `self.query_flags & pkt`.
  Outputs `False`, `True`.
  S assignments and effects `qstate.return_msg = DnsMsg(query_info(self.rr_name, self.rr_type, self.rr_class), flags, *sections)`.
  B/D/U/S qualified by candidate 18 above. Other branches are delimited by the conditions and effects listed. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **ExtState.__init__** (line 309) `(self) → None`.
  S assignments and effects `self._states = [0] * _MODULE_COUNT`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **ExtState.__getitem__** (line 312) `(self, module_id: int) → int`.
  Outputs `self._states[module_id]`.
  B/D/U/S qualified by candidate 19 above. Other branches are delimited by the conditions and effects listed. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **ExtState.__setitem__** (line 315) `(self, module_id: int, state: int) → None`.
  S assignments and effects `self._states[module_id] = state`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **module_qstate.__init__** (line 327) `(self, qinfo: query_info, client_ip: str, client_port: int=0, query_flags: int=0) → None`.
  S assignments and effects `self.qinfo = qinfo`, `self.query_flags = query_flags`, `self.return_msg: DnsMsg &#124; None = None`, `self.return_rcode = RCODE_NOERROR`, `self.ext_state = ExtState()`, `self.no_cache_store = 0`, `self.edns_opts_back_in_iter: list[Any] = []`, `self.mesh_info = MeshInfo(MeshReply(ReplyAddr(client_ip, client_port)))`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **fire_reply_callback** (line 346) `(kind: str, qstate: module_qstate, rep: reply_info &#124; None, rcode: int) → None`.
  Caller sites test_unbound_shim.py:134, test_unbound_shim.py:147, test_unbound_shim.py:152, pfb_dns_proxy.py:411.
  B/D switch on `callback is None`, `Exception`.
  Outputs `None`.
  Observable checks or exceptions `qstate.mesh_info.reply_list is not None`.
  B/D/U/S qualified by candidate 20 above. Other branches are delimited by the conditions and effects listed. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **fire_query_response** (line 358) `(qstate: module_qstate, response: Any) → None`.
  Caller sites test_unbound_shim.py:164, test_unbound_shim.py:176, test_unbound_shim.py:181, pfb_dns_proxy.py:431.
  B/D switch on `callback is None`, `Exception`.
  Outputs `None`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **install** (line 437) `(module_dir: str) → ModuleType`.
  Caller sites test_unbound_shim.py:331, test_unbound_shim.py:352, pfb_dns_proxy.py:119.
  B/D switch on `_saved is not None`, `spec is None or spec.loader is None`, `__all__`, `BaseException`.
  Outputs `module`.
  Observable checks or exceptions `RuntimeError('shim already installed; uninstall() first')`, `ImportError(f'no pfb_unbound.py in {module_dir}')`.
  S assignments and effects `sys.modules['pfb_unbound'] = module`, `sys.path.insert`, `os.path.join`.
  B/D/U/S qualified by candidate 21 above. Other branches are delimited by the conditions and effects listed. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **uninstall** (line 463) `() → None`.
  Caller sites test_unbound_shim.py:339, unbound_shim.py:458, pfb_dns_proxy.py:124, pfb_dns_proxy.py:134.
  B/D switch on `saved is None`, `value is _MISSING`, `hasattr(builtins, name)`, `saved.module is None`, `saved.module_dir in sys.path`, `saved.builtins.items()`.
  Outputs `None`.
  S assignments and effects `sys.modules['pfb_unbound'] = saved.module`, `sys.path.remove`, `callbacks.clear`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

### src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py

Compared with the frontend endpoint normalizer and independent IPv4/IPv6 binary fixtures. Socket-derived ports cover 0 through 65535. ipaddress rejects unknown literals and the family guard rejects mixed pairs.

- **header** (line 12) `(src: tuple[str, int], dst: tuple[str, int], *, tcp: bool) → bytes`.
  Caller sites test_safesearch.py:284, test_safesearch.py:286, test_proxyv2.py:22, test_proxyv2.py:26.
  B/D switch on `src_ip.version != dst_ip.version`, `src_ip.version == 4`, `tcp`.
  Outputs `SIGNATURE + struct.pack('!BBH', _VERSION_PROXY, family &#124; (1 if tcp else 2), len(addresses)) + addresses`.
  Observable checks or exceptions `ValueError(f'address family mismatch: {src_ip} vs {dst_ip}')`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

### src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py

Compared XML extraction and PEM loading with _dot_setup and the actual startup order. The expected user-visible failure mode is continued plain DNS service.

- **_text** (line 35) `(element: ET.Element, child: str) → str`.
  Caller sites pfsense_dot.py:40, pfsense_dot.py:41, pfsense_dot.py:52, pfsense_dot.py:54.
  Outputs `(element.findtext(child) or '').strip()`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **_decode** (line 39) `(entry: ET.Element, kind: str, field: str, where: str) → bytes`.
  Caller sites pfsense_dot.py:57, pfsense_dot.py:82, pfsense_dot.py:83.
  B/D switch on `not text`, `binascii.Error`.
  Outputs `base64.b64decode(text, validate=True)`.
  Observable checks or exceptions `DotConfigError(f'{where}: {label} has no {field}')`, `DotConfigError(f'{where}: {field} of {label} is not valid base64')`.
  S assignments and effects `''.join`.
  B/D/U/S qualified by candidate 22 above. Other branches are delimited by the conditions and effects listed. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **_ca_chain** (line 50) `(root: ET.Element, cert: ET.Element, where: str) → list[bytes]`.
  Caller sites pfsense_dot.py:82.
  B/D switch on `caref and caref not in seen and (caref in authorities)`, `root.findall('ca')`.
  Outputs `chain`.
  S assignments and effects `seen.add`, `chain.append`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **read_settings** (line 62) `(path: str &#124; os.PathLike[str]) → DotSettings`.
  Caller sites test_integration_unbound.py:361, test_integration_unbound.py:420, test_dot.py:60, test_dot.py:71.
  B/D switch on `unbound is None`, `not refid`, `cert is None`, `port.isdecimal() and 0 < int(port) < 65536`, `OSError`, `ET.ParseError`, `root.findall('cert')`, `_text(entry, 'refid') == refid`.
  Outputs `DotSettings(int(port) if port.isdecimal() and 0 < int(port) < 65536 else DEFAULT_PORT, b'\n'.join(chain), key)`.
  Observable checks or exceptions `DotConfigError(f'{where}: cannot read: {exc.strerror or exc}')`, `DotConfigError(f'{where}: not well-formed XML: {exc}')`, `DotConfigError(f'{where}: unbound/sslcertref is empty; pick the SSL/TLS Certificate of the DNS Resolver')`, `DotConfigError(f'{where}: no <cert> with refid {refid!r} (unbound/sslcertref)')`.
  S assignments and effects `b'\n'.join`.
  B/D/U/S qualified by candidate 23 above. Other branches are delimited by the conditions and effects listed. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **_refuse_passphrase** (line 90) `() → NoReturn`.
  Observable checks or exceptions `DotConfigError("the private key of the DNS Resolver's certificate is encrypted with a passphrase; use a key without one")`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **server_context** (line 97) `(settings: DotSettings) → ssl.SSLContext`.
  Caller sites test_no_module.py:156, test_integration_unbound.py:366, test_integration_unbound.py:425, test_dot.py:166.
  B/D switch on `(('chain.pem', settings.chain_pem), ('key.pem', settings.key_pem))`, `OSError`.
  Outputs `context`.
  Observable checks or exceptions `DotConfigError(f"cannot load the DNS Resolver's certificate and key: {exc}")`.
  S assignments and effects `context.minimum_version = ssl.TLSVersion.TLSv1_2`, `handle.write`, `paths.append`.
  B/D/U/S qualified by candidate 24 above. Other branches are delimited by the conditions and effects listed. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

### src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py

Compared module callbacks and socket writer with _upstream_report and the real filtering module. init registers the query_response callback and other event branches pass through.

- **init_standard** (line 47) `(id, env) → dynamic`.
  Caller sites test_upstream_observer.py:97, test_upstream_observer.py:106, test_upstream_observer.py:130, test_upstream_observer.py:139.
  B/D switch on `not register_inplace_cb_query_response(relay_upstream_response, env, id)`, `OSError`.
  Outputs `True`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **deinit** (line 60) `(id) → dynamic`.
  Caller sites pfb_dns_proxy.py:132.
  B/D switch on `_sock is not None`.
  Outputs `True`.
  S assignments and effects `_sock.close`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **inform_super** (line 66) `(id, qstate, superqstate, qdata) → dynamic`.
  Outputs `True`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **operate** (line 70) `(id, event, qstate, qdata) → dynamic`.
  Caller sites test_upstream_observer.py:160, pfb_dns_proxy.py:324.
  B/D switch on `event == MODULE_EVENT_NEW or event == MODULE_EVENT_PASS`, `event == MODULE_EVENT_MODDONE`.
  Outputs `True`.
  S assignments and effects `qstate.ext_state[id] = MODULE_WAIT_MODULE`, `qstate.ext_state[id] = MODULE_FINISHED`, `qstate.ext_state[id] = MODULE_ERROR`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **relay_upstream_response** (line 80) `(qstate, response, **kwargs) → dynamic`.
  Caller sites test_upstream_observer.py:193, test_upstream_observer.py:211, test_upstream_observer.py:212, test_upstream_observer.py:218.
  B/D switch on `reply_list is not None`, `_sock is not None`, `not _warned`, `OSError`, `Exception`, `qstate.edns_opts_back_in_iter`.
  Outputs `True`.
  S assignments and effects `_sock.sendto`.
  B/D/U/S qualified by candidate 25 above. Other branches are delimited by the conditions and effects listed. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

### src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py

Compared listener and reply code with shipped operate, reply callbacks, actual daemon arguments at pfblockerng.inc:4061 and the test callers. UDP tasks and asyncio-created TCP handlers have different owners.

- **ensure_stderr_sink** (line 104) `() → None`.
  Caller sites test_frontend_e2e.py:374, test_frontend_e2e.py:380, pfb_dns_proxy.py:117.
  B/D switch on `not os.access(LOG_DIR, os.W_OK)`.
  B/D/U/S qualified by candidate 26 above. Other branches are delimited by the conditions and effects listed. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **boot** (line 114) `(module_dir: str) → ModuleType`.
  Caller sites test_frontend_e2e.py:359, conftest.py:44, pfb_dns_proxy.py:736.
  B/D switch on `not module.init_standard(shim.MODULE_ID, shim.module_env())`, `BaseException`.
  Outputs `module`.
  Observable checks or exceptions `RuntimeError('pfb_unbound.init_standard() failed')`.
  S assignments and effects `sys.stderr = _stderr_before_boot`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **shutdown** (line 130) `(module: ModuleType) → None`.
  Caller sites test_frontend_e2e.py:363, conftest.py:50, pfb_dns_proxy.py:762.
  S assignments and effects `sys.stderr = _stderr_before_boot`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **lookup_user** (line 142) `(name: str) → pwd.struct_passwd`.
  Caller sites pfb_dns_proxy.py:723.
  B/D switch on `KeyError`.
  Outputs `pwd.getpwnam(name)`.
  Observable checks or exceptions `DropError(f'unknown user {name!r}')`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **drop_privileges** (line 149) `(account: pwd.struct_passwd) → None`.
  Caller sites pfb_dns_proxy.py:735.
  B/D switch on `OSError`.
  Observable checks or exceptions `DropError(f'cannot switch to user {account.pw_name!r}: {exc}')`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **_unmapped** (line 163) `(host: str) → ipaddress.IPv4Address &#124; ipaddress.IPv6Address`.
  Caller sites pfb_dns_proxy.py:173.
  B/D switch on `isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None`.
  Outputs `ip.ipv4_mapped`, `ip`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **proxy_endpoints** (line 170) `(client: tuple[str, int], local: tuple[str, int]) → tuple[tuple[str, int], tuple[str, int]]`.
  Caller sites test_frontend_e2e.py:349, pfb_dns_proxy.py:530, pfb_dns_proxy.py:578.
  B/D switch on `src.version != dst.version`, `src.version == 4`.
  Outputs `((str(src), client[1]), (str(dst), local[1]))`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **parse_hostport** (line 179) `(value: str) → tuple[str, int]`.
  Caller sites test_frontend_e2e.py:385, test_frontend_e2e.py:386, test_frontend_e2e.py:389, pfb_dns_proxy.py:690.
  B/D switch on `not sep or not host or (not port.isdigit()) or (not 0 < int(port) < 65536)`.
  Outputs `(host.removeprefix('[').removesuffix(']'), int(port))`.
  Observable checks or exceptions `ValueError(f'expected HOST:PORT, got {value!r}')`.
  B/D/U/S qualified by candidate 27 above. Other branches are delimited by the conditions and effects listed. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **Listener.close** (line 194) `(self) → None`.
  B/D switch on `sock is not None`, `(self.tcp, self.udp)`.
  S assignments and effects `sock.close`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **bind** (line 204) `(host: str, port: int, *, udp: bool) → Listener`.
  Caller sites test_upstream_observer.py:88, test_upstream_observer.py:129, test_upstream_observer.py:346, test_integration_unbound.py:151.
  B/D switch on `':' in host`, `udp`, `isinstance(exc, OSError)`, `exc.errno`, `opened`, `BaseException`.
  Outputs `Listener(host, tcp, datagrams)`.
  Observable checks or exceptions `ListenError(f'cannot listen on {host}:{port}: {reason}')`.
  S assignments and effects `opened.append`, `sock.close`.
  B/D/U/S qualified by candidate 28 above. Other branches are delimited by the conditions and effects listed. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **bind_all** (line 230) `(listen: Sequence[str], port: int, *, udp: bool) → list[Listener]`.
  Caller sites pfb_dns_proxy.py:729, pfb_dns_proxy.py:733.
  B/D switch on `listen`, `ListenError`.
  Outputs `bound`.
  S assignments and effects `bound.append`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **_edns_for** (line 245) `(query: dnswire.Message) → list[dnswire.RR]`.
  Caller sites pfb_dns_proxy.py:253, pfb_dns_proxy.py:259, pfb_dns_proxy.py:399.
  B/D switch on `opt is None`, `query.additional`, `rr.rtype == dnswire.TYPE_OPT`.
  Outputs `[] if opt is None else [dnswire.make_opt(do=bool(opt.ttl & 32768))]`.
  B/D/U/S qualified by candidate 29 above. Other branches are delimited by the conditions and effects listed. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **_error** (line 250) `(query: dnswire.Message, rcode: int) → bytes`.
  Caller sites pfb_dns_proxy.py:340, pfb_dns_proxy.py:344, pfb_dns_proxy.py:351, pfb_dns_proxy.py:417.
  Outputs `dnswire.encode(dnswire.Message(query.id, flags, query.questions, additional=_edns_for(query)))`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **_answer** (line 256) `(query: dnswire.Message, msg: shim.DnsMsg) → bytes`.
  Caller sites pfb_dns_proxy.py:418.
  Outputs `dnswire.encode(dnswire.Message(query.id, flags, query.questions, msg.answer, msg.authority, additional))`.
  B/D/U/S qualified by candidate 30, 31 above. Other branches are delimited by the conditions and effects listed. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **_is_u16** (line 263) `(value: object) → bool`.
  Caller sites pfb_dns_proxy.py:275, pfb_dns_proxy.py:283.
  Outputs `isinstance(value, int) and (not isinstance(value, bool)) and (0 <= value <= 65535)`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **_upstream_report** (line 267) `(data: bytes) → tuple[shim.module_qstate, shim.DnsMsg]`.
  Caller sites pfb_dns_proxy.py:425.
  B/D switch on `not (isinstance(qname, str) and 0 < len(qname) <= MAX_REPORT_QNAME and _is_u16(qtype) and _is_u16(flags))`, `not (isinstance(client, str) and isinstance(opts, list) and (len(opts) <= MAX_REPORT_OPTIONS))`, `client`, `not (isinstance(opt, list) and len(opt) == 2 and _is_u16(opt[0]))`, `not (isinstance(opt[1], str) and len(opt[1]) <= MAX_REPORT_OPTION_HEX)`, `opts`, `(ValueError, TypeError, KeyError, RecursionError)`, `('client', 'qname', 'qtype', 'flags', 'opts')`.
  Outputs `(qstate, shim.DnsMsg(qinfo, flags, [], [], []))`.
  Observable checks or exceptions `ValueError(f'not a report: {exc!r}')`, `ValueError('qname, qtype or flags is not valid')`, `ValueError('client or opts is not valid')`, `ValueError('option is not [code, hex data]')`, `ValueError('option data is not hex of a sane size')`.
  S assignments and effects `qstate.edns_opts_back_in_iter = options`, `options.append`.
  B/D/U/S qualified by candidate 32 above. Other branches are delimited by the conditions and effects listed. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **Frontend.__init__** (line 298) `(self, module: ModuleType &#124; None, upstream: tuple[str, int], timeout: float=5.0, max_udp_inflight: int=MAX_UDP_INFLIGHT, max_tcp_clients: int=MAX_TCP_CLIENTS) → None`.
  S assignments and effects `self.module = module`, `self.upstream = upstream`, `self.timeout = timeout`, `self.max_udp_inflight = max_udp_inflight`, `self.max_tcp_clients = max_tcp_clients`, `self.udp_inflight = 0`, `self.udp_overloaded = False`, `self.tcp_overloaded = False`, `self._servers: list[asyncio.Server] = []`, `self._udp: list[asyncio.DatagramTransport] = []`, `self._clients: set[asyncio.StreamWriter] = set()`, `self._tasks: set[asyncio.Task[None]] = set()`, `self._observer: tuple[asyncio.DatagramTransport, str] &#124; None = None`, `self._malformed_reported = False`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **Frontend._operate** (line 321) `(self, qstate: shim.module_qstate, event: int) → int`.
  Caller sites pfb_dns_proxy.py:358, pfb_dns_proxy.py:372, pfb_dns_proxy.py:404.
  Outputs `qstate.ext_state[shim.MODULE_ID]`.
  Observable checks or exceptions `module is not None`.
  B/D/U/S qualified by candidate 33 above. Other branches are delimited by the conditions and effects listed. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **Frontend.resolve** (line 327) `(self, wire: bytes, client_ip: str, forward: Forward) → bytes &#124; None`.
  Caller sites test_safesearch.py:102, test_no_module.py:55, test_hostile.py:80, test_frontend_e2e.py:51.
  B/D switch on `len(wire) < 12 or wire[2] & 128`, `flags >> 11 & 15`, `qdcount != 1 or ancount + nscount + arcount > MAX_QUERY_RRS`, `self.module is None`, `reply is None`, `state == shim.MODULE_WAIT_MODULE`, `upstream_reply is None`, `reply.rcode not in (shim.RCODE_NOERROR, shim.RCODE_NXDOMAIN)`, `qstate.return_msg is unchanged and qstate.return_rcode == base_rcode`, `state == shim.MODULE_RESTART_NEXT`, `state != shim.MODULE_FINISHED`, `dnswire.WireError`, `Exception`.
  Outputs `None`, `await forward(wire)`, `_error(dnswire.Message(msg_id, flags), RCODE_FORMERR)`, `_error(query, RCODE_SERVFAIL)`, `reply`, `self._send(query, qstate, relay)`.
  S assignments and effects `qstate.return_msg = shim.DnsMsg.from_message(reply, question)`, `qstate.return_rcode = base_rcode`, `qstate.return_msg, qstate.return_rcode, relay = (None, RCODE_SERVFAIL, None)`.
  B/D/U/S qualified by candidate 34, 35, 36, 37, 38 above. Other branches are delimited by the conditions and effects listed. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **Frontend._chase_cname** (line 384) `(self, query: dnswire.Message, qstate: shim.module_qstate, forward: Forward) → int`.
  Caller sites pfb_dns_proxy.py:376.
  B/D switch on `planted is None or len(planted.answer) != 1 or planted.answer[0].rtype != dnswire.TYPE_CNAME`, `wire is None`.
  Outputs `shim.MODULE_ERROR`, `self._operate(qstate, shim.MODULE_EVENT_MODDONE)`.
  S assignments and effects `qstate.return_msg = shim.DnsMsg(planted.qinfo, planted.rep.flags, [cname, *answers], [], [])`.
  B/D/U/S qualified by candidate 39, 40 above. Other branches are delimited by the conditions and effects listed. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **Frontend._send** (line 406) `(self, query: dnswire.Message, qstate: shim.module_qstate, relay: bytes &#124; None) → bytes`.
  Caller sites pfb_dns_proxy.py:382.
  B/D switch on `msg is None and rcode == shim.RCODE_NOERROR`, `rcode == RCODE_SERVFAIL`, `relay is not None`, `rcode != shim.RCODE_NOERROR or msg is None`.
  Outputs `relay`, `_error(query, rcode)`, `_answer(query, msg)`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **Frontend.relay_upstream_response** (line 420) `(self, data: bytes) → None`.
  Caller sites test_upstream_observer.py:193, test_upstream_observer.py:211, test_upstream_observer.py:212, test_upstream_observer.py:218.
  B/D switch on `not self._malformed_reported`, `ValueError`.
  Outputs `None`.
  S assignments and effects `self._malformed_reported = True`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **Frontend.serve_observer** (line 433) `(self, path: str) → None`.
  Caller sites test_upstream_observer.py:314, test_upstream_observer.py:332, test_upstream_observer.py:350, test_upstream_observer.py:366.
  B/D switch on `not stat.S_ISSOCK(mode)`, `FileNotFoundError`, `BaseException`.
  Observable checks or exceptions `OSError(errno.EEXIST, f'{path} exists and is not a socket')`.
  S assignments and effects `self._observer = (transport, path)`, `os.unlink`, `sock.close`.
  B/D/U/S qualified by candidate 41, 42 above. Other branches are delimited by the conditions and effects listed. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **Frontend.spawn** (line 460) `(self, coro: Coroutine[Any, Any, None]) → None`.
  Caller sites pfb_dns_proxy.py:573.
  S assignments and effects `self._tasks.add`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **Frontend._task_done** (line 465) `(self, task: asyncio.Task[None]) → None`.
  B/D switch on `not task.cancelled() and task.exception() is not None`.
  S assignments and effects `self._tasks.discard`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **Frontend.serve_listeners** (line 470) `(self, listeners: Sequence[Listener], context: ssl.SSLContext &#124; None=None) → list[tuple[str, int]]`.
  Caller sites frontend_helpers.py:60, frontend_helpers.py:67, pfb_dns_proxy.py:743, pfb_dns_proxy.py:744.
  B/D switch on `context is None`, `listener.udp is not None`, `listeners`.
  Outputs `bound`.
  S assignments and effects `self._servers.append`, `self._udp.append`, `bound.append`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **Frontend.stop** (line 487) `(self) → None`.
  Caller sites test_upstream_observer.py:321, test_upstream_observer.py:337, test_upstream_observer.py:356, test_safesearch.py:279.
  B/D switch on `self._observer is not None`, `self._servers`, `list(self._clients)`, `self._udp`, `tasks`.
  S assignments and effects `self._observer = None`, `server.close`, `writer.close`, `transport.close`, `os.unlink`, `task.cancel`.
  B/D/U/S qualified by candidate 43, 44 above. Other branches are delimited by the conditions and effects listed. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **Frontend._turn_away** (line 505) `(self, writer: asyncio.StreamWriter) → None`.
  Caller sites pfb_dns_proxy.py:524.
  B/D switch on `not self.tcp_overloaded`.
  S assignments and effects `self.tcp_overloaded = True`, `writer.close`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **Frontend._tcp_client** (line 515) `(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter, context: ssl.SSLContext &#124; None=None) → None`.
  B/D switch on `len(self._clients) >= self.max_tcp_clients`, `peer is None or local is None`, `context is not None`, `True`, `reply is not None`, `not self._clients`, `(asyncio.IncompleteReadError, TimeoutError, OSError)`, `OSError`.
  Outputs `None`.
  S assignments and effects `self.tcp_overloaded = False`, `writer.close`, `self._clients.add`, `writer.write`, `upstream.close`, `self._clients.discard`.
  B/D/U/S qualified by candidate 45 above. Other branches are delimited by the conditions and effects listed. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **_UdpServer.__init__** (line 558) `(self, frontend: Frontend) → None`.
  S assignments and effects `self.frontend = frontend`, `self.transport: asyncio.DatagramTransport &#124; None = None`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **_UdpServer.connection_made** (line 562) `(self, transport: asyncio.BaseTransport) → None`.
  S assignments and effects `self.transport = transport`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **_UdpServer.datagram_received** (line 565) `(self, data: bytes, addr: Any) → None`.
  B/D switch on `frontend.udp_inflight >= frontend.max_udp_inflight`, `not frontend.udp_overloaded`.
  Outputs `None`.
  S assignments and effects `frontend.udp_overloaded = True`, `frontend.udp_inflight += 1`.
  B/D/U/S qualified by candidate 46 above. Other branches are delimited by the conditions and effects listed. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **_UdpServer._handle** (line 575) `(self, data: bytes, addr: Any) → None`.
  Caller sites pfb_dns_proxy.py:573.
  B/D switch on `reply is not None`, `self.frontend.udp_inflight == 0`.
  Observable checks or exceptions `self.transport is not None`.
  S assignments and effects `self.frontend.udp_inflight -= 1`, `self.frontend.udp_overloaded = False`, `self.transport.sendto`.
  B/D/U/S qualified by candidate 47 above. Other branches are delimited by the conditions and effects listed. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **_ObserverServer.__init__** (line 592) `(self, frontend: Frontend) → None`.
  S assignments and effects `self.frontend = frontend`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **_ObserverServer.datagram_received** (line 595) `(self, data: bytes, addr: Any) → None`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **_ReplyCatcher.__init__** (line 600) `(self, query_id: bytes, result: asyncio.Future[bytes]) → None`.
  S assignments and effects `self.query_id = query_id`, `self.result = result`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **_ReplyCatcher.datagram_received** (line 604) `(self, data: bytes, addr: Any) → None`.
  B/D switch on `data[:2] == self.query_id and (not self.result.done())`.
  S assignments and effects `self.result.set_result`.
  B/D/U/S qualified by candidate 48 above. Other branches are delimited by the conditions and effects listed. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **_ReplyCatcher.error_received** (line 608) `(self, exc: Exception) → None`.
  B/D switch on `not self.result.done()`.
  S assignments and effects `self.result.set_exception`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **_forward_udp** (line 613) `(upstream: tuple[str, int], header: bytes, timeout: float, wire: bytes) → bytes &#124; None`.
  B/D switch on `OSError`, `(TimeoutError, OSError)`.
  Outputs `None`, `await asyncio.wait_for(result, timeout)`.
  S assignments and effects `transport.sendto`, `transport.close`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **_TcpUpstream.__init__** (line 635) `(self, upstream: tuple[str, int], header: bytes, timeout: float) → None`.
  S assignments and effects `self.upstream = upstream`, `self.header = header`, `self.timeout = timeout`, `self._reader: asyncio.StreamReader &#124; None = None`, `self._writer: asyncio.StreamWriter &#124; None = None`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **_TcpUpstream.__call__** (line 642) `(self, wire: bytes) → bytes &#124; None`.
  B/D switch on `self._reader is None or self._writer is None`, `not reused`, `range(2)`, `(OSError, asyncio.IncompleteReadError, TimeoutError)`.
  Outputs `await asyncio.wait_for(self._reader.readexactly(size), self.timeout)`, `None`.
  S assignments and effects `self._reader, self._writer = await asyncio.wait_for(asyncio.open_connection(*self.upstream), self.timeout)`, `self._writer.write`, `self.close`.
  B/D/U/S qualified by candidate 49, 50, 51 above. Other branches are delimited by the conditions and effects listed. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **_TcpUpstream.close** (line 661) `(self) → None`.
  B/D switch on `self._writer is not None`.
  S assignments and effects `self._reader = self._writer = None`, `self._writer.close`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **parse_args** (line 670) `(argv: Sequence[str] &#124; None=None) → argparse.Namespace`.
  Caller sites test_upstream_observer.py:393, test_privilege_drop.py:40, test_privilege_drop.py:41, test_privilege_drop.py:91.
  B/D switch on `ValueError`.
  Outputs `args`.
  B/D/U/S qualified by candidate 52 above. Other branches are delimited by the conditions and effects listed. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **_dot_setup** (line 696) `(config_path: str) → tuple[pfsense_dot.DotSettings &#124; None, ssl.SSLContext &#124; None]`.
  Caller sites pfb_dns_proxy.py:724.
  B/D switch on `pfsense_dot.DotConfigError`.
  Outputs `(settings, pfsense_dot.server_context(settings))`, `(None, None)`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **serve** (line 707) `(args: argparse.Namespace, *, stop: asyncio.Event &#124; None=None, on_ready: Callable[[list[tuple[str, int]]], object] &#124; None=None) → None`.
  Caller sites test_upstream_observer.py:400, test_privilege_drop.py:98, test_no_module.py:259, test_listen_errors.py:72.
  B/D switch on `args.user is not None`, `args.dot`, `not listeners`, `dot is not None`, `account is not None`, `args.no_module`, `module is not None`, `on_ready is not None`, `stop is None`, `(*listeners, *dot_listeners)`, `(signal.SIGINT, signal.SIGTERM)`, `BaseException`, `OSError`, `bound`, `dot_bound`.
  Observable checks or exceptions `ListenError('no address could be bound')`.
  S assignments and effects `listeners.extend`, `dot_listeners.extend`, `listener.close`, `', '.join`.
  B/D/U/S qualified by candidate 53, 54 above. Other branches are delimited by the conditions and effects listed. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

- **main** (line 765) `(argv: Sequence[str] &#124; None=None) → int`.
  B/D switch on `(DropError, ListenError)`.
  Outputs `1`, `0`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E new entry point in the snapshot. Native interaction is covered in the file note and candidates.

### src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py

Compared with the callers in the shim and frontend, independent hand-built test messages and DNS message field bounds. Unknown RDATA is opaque. Known name-bearing layouts consume exactly their RDLENGTH.

- **type_str** (line 85) `(rtype: int) → str`.
  Caller sites unbound_shim.py:185, unbound_shim.py:219, pfb_dns_proxy.py:350, pfb_dns_proxy.py:362.
  Outputs `_TYPE_NAMES.get(rtype, f'TYPE{rtype}')`.
  B/D/U/S qualified by candidate 55 above. Other branches are delimited by the conditions and effects listed. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **Message.rcode** (line 115) `(self) → int`.
  Outputs `self.flags & 15`.
  B/D/U/S qualified by candidate 56 above. Other branches are delimited by the conditions and effects listed. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **Message.opcode** (line 119) `(self) → int`.
  Outputs `self.flags >> 11 & 15`.
  B/D straight-line delegation or projection. U assumes the caller supplies the signature and fixture types. S returns or forwards the displayed result and effects. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **make_opt** (line 123) `(udp_size: int=1232, *, do: bool=False) → RR`.
  Caller sites test_unbound_shim.py:274, test_unbound_shim.py:289, test_dnswire.py:110, frontend_helpers.py:40.
  B/D switch on `do`.
  Outputs `RR('.', TYPE_OPT, udp_size, 32768 if do else 0, b'')`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **_label_text** (line 131) `(label: bytes) → str`.
  Caller sites dnswire.py:144.
  B/D switch on `octet in (46, 92)`, `33 <= octet <= 126`, `label`.
  Outputs `''.join(out)`.
  S assignments and effects `out.append`, `''.join`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **labels_to_text** (line 143) `(labels: list[bytes]) → str`.
  Caller sites dnswire.py:195, dnswire.py:279, dnswire.py:290.
  B/D switch on `labels`.
  Outputs `''.join((_label_text(label) + '.' for label in labels)) or '.'`.
  S assignments and effects `''.join`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **name_to_labels** (line 147) `(name: str) → list[bytes]`.
  Caller sites unbound_shim.py:181, unbound_shim.py:276, dnswire.py:190, dnswire.py:314.
  B/D switch on `name == '.'`, `not name`, `i < len(name)`, `char == '\\'`, `i >= len(name)`, `name[i].isdigit()`, `len(digits) != 3 or not digits.isdigit() or int(digits) > 255`, `char == '.'`, `not current`, `current`, `any((len(label) > _MAX_LABEL for label in labels))`, `sum((len(label) + 1 for label in labels)) + 1 > _MAX_NAME`, `labels`.
  Outputs `[]`, `labels`.
  Observable checks or exceptions `ValueError('empty name')`, `ValueError(f'dangling escape in {name!r}')`, `ValueError(f'bad \\DDD escape in {name!r}')`, `ValueError(f'empty label in {name!r}')`, `ValueError(f'label longer than {_MAX_LABEL} octets in {name!r}')`, `ValueError(f'name longer than {_MAX_NAME} octets')`.
  S assignments and effects `current.append`, `labels.append`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **encode_name** (line 189) `(name: str) → bytes`.
  Caller sites test_safesearch.py:139, test_safesearch.py:223, test_integration_unbound.py:325, test_integration_unbound.py:475.
  B/D switch on `name_to_labels(name)`.
  Outputs `b''.join((bytes([len(label)]) + label for label in name_to_labels(name))) + b'\x00'`.
  S assignments and effects `b''.join`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **name_from_rdata** (line 193) `(rdata: bytes) → str`.
  Caller sites pfb_dns_proxy.py:398.
  Outputs `labels_to_text(_read_labels(rdata, 0)[0])`.
  B/D/U/S qualified by candidate 57 above. Other branches are delimited by the conditions and effects listed. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **_read_labels** (line 198) `(data: bytes, pos: int) → tuple[list[bytes], int]`.
  Caller sites dnswire.py:195, dnswire.py:250, dnswire.py:274, dnswire.py:282.
  B/D switch on `True`, `cur >= len(data)`, `octet == 0`, `end is not None`, `octet & 192 == 192`, `cur + 1 >= len(data)`, `end is None`, `target >= cur`, `hops > _MAX_HOPS`, `octet & 192`, `cur + 1 + octet > len(data)`, `wire_len > _MAX_NAME`.
  Outputs `(labels, end if end is not None else cur + 1)`.
  Observable checks or exceptions `WireError('truncated name')`, `WireError('truncated compression pointer')`, `WireError('compression pointer does not point backwards')`, `WireError(f'more than {_MAX_HOPS} compression pointers in one name')`, `WireError('reserved label type or label longer than 63 octets')`, `WireError('truncated label')`, `WireError(f'name longer than {_MAX_NAME} octets')`.
  S assignments and effects `labels.append`.
  B/D/U/S qualified by candidate 58 above. Other branches are delimited by the conditions and effects listed. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **_expand_rdata** (line 242) `(data: bytes, rtype: int, start: int, end: int) → bytes`.
  Caller sites dnswire.py:290.
  B/D switch on `layout is None`, `part is None`, `cur > end`, `cur + part > end`, `cur != end`, `layout`, `labels`.
  Outputs `data[start:end]`, `bytes(out)`.
  Observable checks or exceptions `WireError('name overruns rdata')`, `WireError('fixed rdata field overruns rdata')`, `WireError('rdata length mismatch')`.
  S assignments and effects `b''.join`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **parse** (line 264) `(data: bytes) → Message`.
  Caller sites test_upstream_observer.py:432, test_unbound_shim.py:26, test_unbound_shim.py:276, test_unbound_shim.py:299.
  B/D switch on `len(data) < _HEADER.size`, `qdcount * 5 + (ancount + nscount + arcount) * 11 > len(data) - _HEADER.size`, `pos + 4 > len(data)`, `pos + 10 > len(data)`, `pos + rdlength > len(data)`, `range(qdcount)`, `((message.answers, ancount), (message.authority, nscount), (message.additional, arcount))`, `range(count)`.
  Outputs `message`.
  Observable checks or exceptions `WireError('short header')`, `WireError('record counts exceed packet size')`, `WireError('truncated question')`, `WireError('truncated record')`, `WireError('rdata overruns packet')`.
  S assignments and effects `message.questions.append`, `section.append`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **encode** (line 299) `(message: Message) → bytes`.
  Caller sites test_upstream_observer.py:180, test_unbound_shim.py:276, test_unbound_shim.py:299, test_safesearch.py:71.
  B/D switch on `message.questions`, `(*message.answers, *message.authority, *message.additional)`.
  Outputs `bytes(out)`.
  S assignments and effects `out.extend`.
  B/D/U/S qualified by candidate 59 above. Other branches are delimited by the conditions and effects listed. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **encode.put_name** (line 313) `(name: str) → None`.
  Caller sites dnswire.py:328, dnswire.py:331.
  B/D switch on `suffix in seen`, `len(out) < 16384`, `enumerate(labels)`, `labels`.
  Outputs `None`.
  S assignments and effects `seen[suffix] = len(out)`, `out.extend`, `out.append`.
  B/D/U/S qualified by candidate 59 above. Other branches are delimited by the conditions and effects listed. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **_txt_rdata** (line 340) `(rest: str) → bytes`.
  B/D switch on `not strings or any((len(s) > 255 for s in strings))`, `shlex.split(rest)`, `strings`.
  Outputs `b''.join((bytes([len(s)]) + s for s in strings))`.
  Observable checks or exceptions `ValueError('TXT needs at least one character-string of at most 255 octets')`.
  S assignments and effects `b''.join`.
  B/D/U/S qualified by candidate 60 above. Other branches are delimited by the conditions and effects listed. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **_soa_rdata** (line 347) `(rest: str) → bytes`.
  B/D switch on `len(fields) != 7`, `any((not 0 <= number <= 4294967295 for number in numbers))`, `fields[2:]`, `numbers`.
  Outputs `encode_name(fields[0]) + encode_name(fields[1]) + struct.pack('!IIIII', *numbers)`.
  Observable checks or exceptions `ValueError('SOA rdata is: mname rname serial refresh retry expire minimum')`, `ValueError('SOA counter out of range')`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

- **rr_from_text** (line 366) `(line: str) → RR`.
  Caller sites test_unbound_shim.py:271, test_unbound_shim.py:272, test_unbound_shim.py:296, test_unbound_shim.py:297.
  B/D switch on `len(parts) < 5`, `not ttl.isdigit() or int(ttl) > 4294967295`, `rclass.upper() != 'IN'`, `rtype.upper() not in _TEXT_RDATA`.
  Outputs `RR(name, code, CLASS_IN, int(ttl), build(rest))`.
  Observable checks or exceptions `ValueError(f"expected 'name ttl IN type rdata': {line!r}")`, `ValueError(f'bad ttl {ttl!r}')`, `ValueError(f'unsupported class {rclass!r}')`, `ValueError(f'unsupported RR type {rtype!r}')`.
  B/D reviewed across the listed switches. U assumed where runtime types or external failures extend the exercised domain. S follows the listed effects and returns. E native API comparison applies as described above. Exact parity outside the shipped caller is assumed.

## Outside my lens

The shared-host test-directory issue is included in the candidate ledger. No additional unlocated suspicion.

## Not checked

Static inspection only. No tests, exploit probes, full gates, containers or appliance runs. No exact pfSense kernel settings, packaged Unbound build, runtime scheduler, or exhaustive operating-system failure injection was verified. External Unbound comparisons use release 1.22.0. Sequence-dependent runtime outcomes and the fixture domains above remain assumptions where marked.

