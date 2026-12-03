# Cleanup review B · pfBlockerNG/pfBlockerNG#3517

Snapshot `8ce115ea7e36968faba216c9769fa5c4b268c29b`. Static discovery. Bare product filenames below are under `src/usr/local/pkg/pfblockerng/dns_proxy/`. Test filenames are under `tests/dns_proxy/`.

## Candidates

| Reach | Confidence | Location | Scenario, evidence and consequence |
|---|---|---|---|
| n/a | sure | test_upstream_observer.py:377 | The listener-error suite defines the same quiet_boot fixture at line 51. Both boot the real module, replace pfb_log, switch cwd and arrange stderr restoration. Move one 13-line fixture to conftest. |
| n/a | sure | test_unbound_clause_shape.py:83 | Both Docker suites probe the daemon, inspect the same tag and conditionally build the same image from the same Dockerfile (test_integration_unbound.py:173). Share the eight-line image setup while preserving the different network namespaces. |
| n/a | sure | test_safesearch.py:105 | Its answer projection is identical to test_frontend_e2e.py:54. The integration helper parses wire bytes then makes the same projection. Keep one projection; retain parsing at the wire boundary. |
| n/a | sure | test_no_module.py:62 | _Collector duplicates the entire datagram protocol in test_hostile.py:138. Both overload tests collect raw responses the same way. Share one six-line class. |
| n/a | sure | test_no_module.py:58 | _framed duplicates test_connection_limits.py:83. Share one length-prefix helper. |
| n/a | sure | test_integration_unbound.py:149 | _free_port duplicates dot_helpers.free_port byte-for-byte; callers use the same loopback/TCP semantics. Delete four lines and import the existing helper. |
| n/a | sure | test_hostile.py:41 | _hdr and test_dnswire.py:15 pack the same six header fields, with different default flags. One builder with explicit flags avoids another signature and implementation. |
| n/a | sure | frontend_helpers.py:135 | FakeAuthoritative has one construction site which never passes delay. slow_authoritative changes the live attribute between tests. Keep that attribute and drop the constructor option. |
| n/a | sure | frontend_constants.py:69 | Both LogFeed.wait_for users discard its full-list snapshot and supply predicates ignoring the argument; neither varies the timeout. Return None, accept a zero-argument predicate, and avoid copying every log row on success. |
| n/a | sure | dot_helpers.py:29 | Every certificate generator uses the default basename. Retain the passphrase variation; remove the name argument. |
| n/a | sure | unbound_shim.py:129 | RRSetData builds a parallel TTL list for each RR and stores signature counts and appended signature payloads. The module reads RR data only through count; the reads stop before appended signatures. It reads rep.ttl separately. Eliminate per-record TTL storage, signature payload copying and the signature counter, preserving grouping and minimum TTL. |
| n/a | sure | unbound_shim.py:159 | The module reads an_numrrsets and indexes rrsets (including [0] on an empty answer). No production reader uses ns_numrrsets, ar_numrrsets, rrset_count or authoritative. Remove those four fields/properties, corresponding per-section counts and the duplicated AA assignment; retain the flags and order. |
| n/a | sure | unbound_shim.py:174 | query_info.qname and qclass_str are exercised by the shim test, while the shipped consumer reads qname_str, qname_list, qtype_str and numeric fields. Remove two computed properties. |
| n/a | sure | unbound_shim.py:260 | DNSMessage.default_ttl and .question are populated but never read. The shipped module passes four arguments and appends complete text records with their own TTLs. Remove a parameter, two assignments and an empty list per replacement. |
| n/a | sure | unbound_shim.py:308 | ExtState allocates 16 slots and wraps two list operations for every query. The proxy uses module ID zero for every operation; the module indexes only by its supplied ID. A single-element list meets the contract. Remove a class and constant. |
| n/a | sure | unbound_shim.py:319 | module_env.cfg and .worker have no reader. The shipped init passes env on to registration; the registrar ignores it. Keep the environment object required by the call, remove its two class attributes. |
| n/a | sure | unbound_shim.py:327 | Both production constructions pass client_port=0 and the callbacks use addr; query_flags is copied into qstate but never read. The distinct DNSMessage.query_flags does have a reader. Drop the port and qstate query-flags parameters, their fields and positional arguments. Default no_cache_store and initial rep.security likewise have no runtime reader; the unchanged module can still assign these dynamic attributes. |
| n/a | sure | unbound_shim.py:104 | The module must register cache and local reply callbacks during boot, but the proxy never dispatches either kind. Preserve the success-returning registration entry points and remove the two retained callable entries. |
| n/a | likely | unbound_shim.py:43 | The module constructs messages with QR, RA and RD. AA is set only by shim tests, and TC/CD/AD are never supplied by a production DNSMessage constructor. The shim translates seven runtime bits on each synthesized answer. Shrink the conversion to the supplied flags and prune corresponding unconsumed builtin exports; retain separate wire flags used on real incoming packets. MODULE_WAIT_SUBQUERY and several security constants are also imported only under TYPE_CHECKING or exposed solely by the shim. |
| n/a | likely | unbound_shim.py:437 | Production boots one module per daemon process. Saving previous builtins and sys.modules entries serves repeated in-process installs and collision with pytest's preinstalled stub (tests/conftest.py:18). The actual service already loads the module with importlib; setting injected names directly on its module object before exec could eliminate the builtin snapshot/restore and most of _Saved (roughly 30 lines). Check runtime companion imports before changing injection. |
| n/a | sure | pfb_dns_proxy.py:301 | The service always constructs Frontend with default UDP/TCP caps. Only tests lower them through constructor arguments. Keep cap enforcement and test with patched constants; remove two arguments and two stored configuration values. |
| n/a | sure | pfb_dns_proxy.py:710 | main passes neither stop nor on_ready. Both are in-process harness controls, including a branch which skips installing production signal handlers. Move readiness and stop coordination to test fixtures or use the existing subprocess harness for lifecycle tests; two production parameters and their branches can go. The listener-address return value is used in real startup logs and should stay. |
| n/a | sure | pfb_dns_proxy.py:690 | --upstream is parsed for validation, discarded, then parsed identically at line 744. Parse once as part of argument handling; retain the original printable address or format the parsed endpoint for the startup log. |
| n/a | likely | pfb_dns_proxy.py:292 | Each observer report constructs a complete qstate, a DNS message, three empty sections and empty RR sets. The real callback reads the qname, qtype, client, options and response.rep.flags (pfb_unbound.py:3918). Provide that small shape without running _build_rrsets or allocating per-query module state. |
| n/a | likely | pfb_upstream_observer.py:89 | Every upstream EDNS option is hex-encoded, sent, decoded and wrapped. The destination classifier filters for EDE (pfb_unbound.py:_parse_ede_options). Send only EDE options while retaining flags for NXRA. This shrinks datagrams and avoids irrelevant parsing on both sides. |
| n/a | sure | dnswire.py:119 | Message.opcode is only tested. Production must check the opcode before full parse and already extracts it at pfb_dns_proxy.py:338. Remove the unused property. TYPE_SRV at line 31 is likewise named only by one wire test and duplicates the shim's RR number. |
| n/a | sure | dnswire.py:123 | Every production make_opt call uses UDP size 1232. A shim test varies it to construct an upstream message. Use an explicit RR in that fixture and remove the product argument unless advertised size is made client-dependent. |
| n/a | sure | pfb_dns_proxy.py:701 | The DoT setup returns the entire DotSettings to serve, which only reads its port. Its local therefore retains the decoded private-key PEM and chain during the service wait after OpenSSL has loaded them. Return the port and context; drop the extra long-lived key copy. |
| n/a | likely | pfb_dns_proxy.py:1 | The shipped CLI identifies itself in --help as prototype issue #3512 and duplicates the option list/defaults in its module header and argparse. Keep the operational example and implementation-specific limits; remove the duplicate options synopsis and update the CLI description. |
| supported | sure | pfb_dns_proxy.py:686 | **Outside lens.** The amended owner decision in pfBlockerNG/pfBlockerNG#3515 requires independent proxy-on/DNSBL-off operation. The Python CLI implements it, but the only installed launcher (pfblockerng.inc:4061) never passes --no-module. Tests call that option themselves. An operator cannot select this tested path through the shipped service. The supplied PR body also describes the older DNSBL-coupled switch. |
| supported | sure | pfsense_dot.py:45 | **Outside lens.** A non-ASCII character in the configured base64 certificate or key raises ValueError when Python converts the input string to ASCII. _decode catches binascii.Error only; _dot_setup catches DotConfigError only. Plain listener startup is skipped, contrary to the promised DoT-only failure. |
| supported | sure | pfsense_dot.py:104 | **Outside lens.** A temporary directory/file creation or write error (e.g. full temporary filesystem) happens outside the load_cert_chain exception handler. OSError escapes _dot_setup before any plain socket binds. Plain DNS is lost for a TLS-only setup failure. |
| supported | likely | pfb_dns_proxy.py:276 | **Outside lens.** The sender transmits all options while the receiver rejects the entire report if the count exceeds eight or any hex payload exceeds the cap. A legitimate EDE plus unrelated options can lose the block log even though the classifier needs only the EDE and flags. |
| latent | sure | unbound_shim.py:451 | **Outside lens.** os.chdir precedes the guarded import. An absent module directory leaves the newly injected builtins, sys.path entry and _saved behind, so a caller that fixes the directory and retries boot in-process gets “shim already installed”. The normal daemon exits. |
| supported | likely | pfb_dns_proxy.py:440 | **Outside lens.** serve_observer unlinks any existing socket node without checking whether a live instance owns it. A second instance using another DNS port with the same module directory can divert reports; stopping the first then unlinks the second's socket. The packaged rc script normally prevents simultaneous instances. |
| supported | sure | pfb_dns_proxy.py:448 | **Outside lens.** If socket bind succeeds but chmod or transport setup fails, the exception path closes the descriptor without unlinking the new node. _observer was never set, so stop cannot clean it; the filesystem reports an observer socket while detection is off. |
| supported | likely | pfb_dns_proxy.py:652 | **Outside lens.** Upstream TCP drain lacks the timeout used for connect and reads. If the upstream stalls and the write crosses the transport high-water mark, a client slot can wait past --timeout. Reaching the high-water mark depends on kernel buffering. |
| latent | sure | hang_guard.py:25 | **Outside lens.** The fixture saves the previous alarm handler, replaces the process interval timer, and disables that timer at teardown. A runner that already armed ITIMER_REAL loses its deadline. |
| supported | likely | test_integration_unbound.py:149 | **Outside lens.** The test reserves an ephemeral TCP port, releases it, then starts Docker Unbound later to acquire TCP and UDP. Another worker or service can take the port in between, and UDP availability was never checked. A collision fails an otherwise valid integration run. |
| n/a | sure | test_safesearch.py:250 | An injected module returns RESTART_NEXT without a referral; the e2e suite already checks SERVFAIL for the same condition. Keep the SafeSearch assertion that no chase reached the upstream and drop the duplicate case (roughly ten lines). |
| n/a | sure | unbound_shim.py:207 | _build_rrsets accumulates a list of every TTL solely for the final min(). Track the running minimum while visiting the same records, saving a second collection and pass per answer. |
| n/a | likely | unbound_shim.py:29 | Several RR numbers repeat dnswire constants numerically. Use the existing codec constants for matching shim aliases; retain the Unbound names required by the unchanged module. |
| n/a | sure | pfb_dns_proxy.py:748 | With a module booted but forwarding disabled, serve creates an observer socket even though pfblockerng.inc:12290 omits the only production sender. Gate listener creation on whether the observer is configured, allowing for any supported live change of forwarding. |
| supported | sure | pfsense_dot.py:87 | **Outside lens.** An excessively long decimal tlsport passes isdecimal but int(port) can raise the interpreter's integer-string length ValueError before the range check. Invalid port should use 853; this case can abort plain DNS startup too. Applies with the normal Python 3.11+ conversion limit enabled. |
| supported | likely | test_unbound_clause_shape.py:75 | **Outside lens.** The socket collector filters to loopback addresses before the test checks equality. An accidental additional wildcard or LAN listener can escape the test while exposing the resolver. The collector would need to retain unexpected addresses for the “only loopback” claim. |

## Inventory and verdicts

The following inventory runs in descending path order, with tests first. The six checks, in order, are runtime use (pytest collection or fixture use for tests), superseded code, duplication, production test seams, stated need, and scope. The symbol appendix indexes definitions, inputs, fields, branches and static reference sites for cross-checking. Lexical matches alone do not prove dynamic use. The per-file verdicts cover their listed members collectively, with exceptions identified in the candidate table. Where a per-unit claim is unverified it remains assumed.


- **test_upstream_observer.py.** Observer registration, datagram contract and logging through an actual socket. pytest constructs the fake registry and feeds reports to real module callbacks. Shared quiet_boot duplicates the bind-error fixture.

- **test_unbound_shim.py.** Injected names, layouts, callbacks and install/restore. tests/conftest.py already preloads the stub; these tests check the separate shipped adapter. Several assertions are the sole use of the modeled shape (see candidates).

- **test_unbound_clause_shape.py.** PHP move clause and actual Unbound socket ownership. Reads DnsProxyResolverMoveTest.php and invokes Unbound through Docker. Fixture setup duplication as listed.

- **test_safesearch.py.** SafeSearch live chase, baked fallback and client identity. Uses ss_booted, FakeUnbound and transport helpers. Answer projection duplicates e2e; restart-without-referral overlaps e2e coverage.

- **test_proxyv2.py.** Four hand-calculated protocol vectors and failure conditions are independent of the product encoder; used by pytest to pin real client address forwarding.

- **test_privilege_drop.py.** Privilege ordering, failure and effective UID/GID of the running subprocess. Mock calls check ordering; process/file observations check actual privilege transition. Direct no-drop mode is only reached by standalone invocation.

- **test_no_module.py.** Forward-only decisions, process startup and all three transports. This is explicitly required by the amended issue; installed command lacks the corresponding option. Collector and framing duplicates listed above.

- **test_listen_errors.py.** Partial bind failures, failed DoT and all listeners down. Exercises in-process and command exit paths. Quiet boot fixture repeats observer fixture.

- **test_integration_unbound.py.** Real Unbound, controlled authoritative responses and service-log evidence of client identity, filtering and raw upstream EDE. Distinct from fake upstream tests; duplicated Docker image setup and port finder.

- **test_hostile.py.** Bounded handling of invalid packets, descriptor failures, timeouts and retry. Uses synthetic wire packets and controlled endpoints. Header and collector duplicates listed.

- **test_frontend_e2e.py.** Drive real module with fake upstream, then actual plain sockets. Tests decisions, logs and reply preservation; repeated answer projection and SafeSearch error scenario.

- **test_dot.py.** Resolver XML/CA chain, temporary files, certificate errors and actual TLS sessions. Linux tests construct their own config. Missing DoT-only failure cases listed above.

- **test_dnswire.py.** Hand-built wire vectors and parser/encoder limits. Independent of encoder for expected bytes. Message.opcode and named TYPE_SRV are test-only.

- **test_connection_limits.py.** Plain/TLS cap, timeout and handshake ordering. Tests override limits to use small budgets. Traceback predicate tests validate all supported error channels, with negative and positive controls.

- **hang_guard.py.** Autouse alarm for off-appliance DNS tests. Local watchdog is needed because pytest-timeout is smoke-only (pyproject.toml:126). Timer restoration issue listed.

- **frontend_helpers.py.** Common query/transport builders, fake upstream, authoritative server, process and concurrency helpers. Callers include socket, resolver and integration tests; FakeAuthoritative.delay constructor option unused.

- **frontend_constants.py.** Fixture paths, checked-in input text, log capture and boot result. Imported by conftest and tests. LogFeed return/callback variation listed.

- **dot_helpers.py.** TLS test certificates, XML builders, port finder and TLS exchanges. Used by DoT, privilege, integration and cap suites. Duplicate free-port helper and unused name parameter.

- **conftest.py.** pytest boot, config, log, bypass, forwarding, SafeSearch and certificate fixtures. Collected by fixture name; hang_guard import intentionally re-exports an autouse fixture.

- **unbound_shim.py.** Shim fulfills bare-name lookups and object shape for unchanged pfb_unbound.py. Stub in stubs/python is for tests and stores fake state, so cannot serve as runtime implementation. Export, layout, state and restore exceptions listed.

- **proxyv2.py.** One PROXYv2 header producer called from UDP and TCP. Endpoint normalization is separate because clients may be IPv4 mapped. Both transport encodings and address families have real client inputs.

- **pfsense_dot.py.** DoT config/CA decoding and server context. Invoked at startup before dropping privileges. File-based certificate loading and passphrase refusal serve actual startup requirements. Failure leaks and key lifetime listed.

- **pfb_upstream_observer.py.** Unbound lifecycle hooks and raw upstream callback. Existing classifier is reused by dispatch on the proxy side. Producer sends excess metadata; required framework callback arguments alone do not count as surplus.

- **pfb_dns_proxy.py.** Service boot, bind, privileges, decisions/forwarding, limits, teardown, parser and CLI. rc is the normal entry; asyncio dispatches sockets. Candidates identify injection, duplicate parsing, optional mode wiring and report overhead.

- **dnswire.py.** Stdlib DNS wire names, messages and record conversion for unchanged module. Used for client validation, block synthesis, SafeSearch and forwarded reply inspection. Existing type-check stubs cannot parse packets. Test-only members and EDNS variation listed.

### Existing implementation and supersession

The pre-existing filter, SafeSearch, EDE classifier, logging and file watchers remain live both as the embedded Unbound module with the switch off and as the proxy's imported module with DNSBL on. Removing that code would break both configurations. The test stub and existing Python module suite remain in use independently. Repository search found no retained prototype/dns_frontend source tree. pfblockerng.inc:4027 generates the service command, :12290 selects the observer, and the apply/install paths still use the resolver predicates. The PHP move test supplies the fixture clause, and the smoke suite exercises the deployed service. No new Python package dependency is present in the six shipped modules. The Docker and OpenSSL CLI dependencies belong to tests.

### Symbol and branch inventory

Each entry gives its definition line, arguments, state writes, branch locations and static readers or callers within the reviewed Python code and unchanged filtering module. Test functions are pytest entry points. Nested callbacks, fixtures, event-loop and Unbound hooks also have implicit callers. Shared names may match unrelated references. Where there is no verified consumer, verdict is assumed unless a candidate above identifies one. Numbers after an @ are source lines.

#### tests/dns_proxy/test_upstream_observer.py

- L32 `OBSERVER` — test_upstream_observer@54.
- L33 `T` — test_upstream_observer@391,397, test_integration_unbound@231,232,233.
- L35 `NXDOMAIN_RECURSIVE` — test_upstream_observer@76,117,177.
- L36 `EDE15_BLOCKED` — test_upstream_observer@77,109,118,178,230,235,317.
- L37 `CLIENT` — test_upstream_observer@75,114,174,198,324, test_safesearch@100, test_no_module@55, test_frontend_e2e@49,107,124,172,184,245.
- L38 `MODULE_EVENT_REPLY` — test_upstream_observer@153.
- L42 `Observer()` — test_upstream_observer@48,66,96,103,124,135,157,165,309.
  - L43 `module` — test_upstream_observer@58,64,65,66,67,97,106,130,138,139,160,166,184,316,383,384, test_unbound_shim@29,38,39,333,334,335,343, test_safesearch@101,243,257,270, test_privilege_drop@77,78, test_no_module@54,78,240,241, test_listen_errors@57,58, test_integration_unbound@234,365, test_hostile@78,155,194,222,282,308,314,363, test_frontend_e2e@50,259,270,281,288,297,307,363,407,436,459,481,482,483, test_dot@232,233,276, test_connection_limits@196,229,256,276,301,323,340,366,393, conftest@46,48,50, unbound_shim@455,456,460,475,478, pfb_dns_proxy@121,127,132,306,322,323,324,347,741,745,761,762.
  - L44 `registered` — test_upstream_observer@61,66,98,111,131,142,318.
- L48 `observer()` — test_upstream_observer@97,98,106,111,130,131,138,139,142,160,166,316,318, test_no_module@294,307, test_integration_unbound@77,78,185,186,199. Branches: 57, 68.
  - L60 `register(callback: Any, env: Any, id: int)` — test_upstream_observer@64, frontend_helpers@148,149, unbound_shim@100.
- L72 `_upstream_response(name: str='blocked.example.', qtype: int=shim.RR_TYPE_A, client: str=CLIENT, flags: int=NXDOMAIN_RECURSIVE, options: tuple[tuple[int, bytes], ...]=(EDE15_BLOCKED,))` — test_upstream_observer@108,131,140,158,317.
- L86 `_listen(path: Path)` — test_upstream_observer@107.
- L96 `test_the_observer_registers_the_upstream_response_callback_and_nothing_else(observer: Observer)` — pytest discovery.
- L102 `test_the_observer_sends_the_raw_upstream_facts_in_one_datagram(observer: Observer, tmp_path: Path, monkeypatch: pytest.MonkeyPatch)` — pytest discovery.
- L123 `test_resolution_goes_on_when_the_proxy_is_not_listening(observer: Observer, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, listener: str)` — pytest discovery. Branches: 127.
- L134 `test_a_response_the_observer_cannot_describe_resolves_on_and_says_so(observer: Observer, monkeypatch: pytest.MonkeyPatch)` — pytest discovery.
- L157 `test_the_observer_is_a_pass_through_in_unbounds_module_chain(observer: Observer, event: int, state: int)` — pytest discovery.
- L165 `test_the_observer_and_the_proxy_agree_on_the_socket_name(observer: Observer)` — pytest discovery.
- L172 `_report(**overrides: Any)` — test_upstream_observer@193,211,212,218,223,235,246,247,248,249,250,251,252,253,254,255,256,257,258,259,260,261,262,263,275,283,353.
- L183 `_frontend(booted: Booted)` — test_upstream_observer@193,210,218,223,272,289,296,313,331,349,366.
- L187 `_upstream_blocks(booted: Booted)` — test_upstream_observer@194,213,219,224,274,276,290,305,306, test_integration_unbound@565,584,609,610,635.
- L192 `test_a_reported_upstream_block_is_logged_as_the_module_logs_one(fwd_booted: Booted)` — pytest discovery.
- L209 `test_a_report_of_an_ordinary_response_logs_nothing(fwd_booted: Booted)` — pytest discovery.
- L216 `test_a_reported_block_is_not_logged_while_the_resolver_is_not_forwarding(booted: Booted)` — pytest discovery.
- L222 `test_a_report_without_a_client_is_logged_against_the_resolver(fwd_booted: Booted)` — pytest discovery.
- L227 `_block_option_of_hex_size(digits: int)` — test_upstream_observer@263,283.
- L233 `_block_with_options(count: int)` — test_upstream_observer@264,282.
- L238 `MALFORMED` — test_upstream_observer@268.
- L269 `test_a_malformed_report_is_dropped_and_the_next_good_one_is_still_logged(fwd_booted: Booted, datagram: bytes)` — pytest discovery.
- L287 `test_a_report_exactly_at_a_size_cap_is_still_logged(fwd_booted: Booted, datagram: bytes)` — pytest discovery.
- L293 `test_malformed_reports_are_warned_about_once_not_once_each(fwd_booted: Booted, capfd: pytest.CaptureFixture[str])` — pytest discovery. Branches: 297.
- L303 `_row_logged(booted: Booted, name: str)` — test_upstream_observer@319,354.
- L309 `test_what_the_observer_sends_over_the_socket_is_logged_by_the_proxy(fwd_booted: Booted, observer: Observer)` — pytest discovery. Branches: 315.
  - L312 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 315.
- L327 `test_the_socket_is_private_to_its_owner_and_gone_when_the_proxy_stops(tmp_path: Path, fwd_booted: Booted)` — pytest discovery. Branches: 333.
  - L330 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 333.
- L343 `test_a_stale_socket_file_from_a_previous_proxy_is_replaced(tmp_path: Path, fwd_booted: Booted)` — pytest discovery. Branches: 351.
  - L348 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 351.
- L361 `test_a_file_that_is_not_a_socket_is_never_removed(tmp_path: Path, fwd_booted: Booted)` — pytest discovery.
  - L365 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406.
- L377 `quiet_boot(module_dir: Path, monkeypatch: pytest.MonkeyPatch)` — implicit, literal lookup, or no static reader.
  - L381 `boot_without_log_files(directory: str)` — test_upstream_observer@388, test_privilege_drop@84, test_no_module@245, test_listen_errors@62, test_frontend_e2e@485, test_dot@235.
- L391 `_serving(module_dir: Path, during: Callable[[tuple[str, int]], Awaitable[T]])` — test_upstream_observer@421,434. Branches: 401, 403, 405.
  - L397 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 401, 403, 405.
- L415 `test_the_proxy_listens_for_the_observer_in_the_module_dir_while_it_serves(module_dir: Path, quiet_boot: None)` — pytest discovery.
  - L418 `during(_server: tuple[str, int])` — test_upstream_observer@407,421,434.
- L425 `test_dns_is_served_without_upstream_block_logging_when_the_socket_cannot_be_made(module_dir: Path, quiet_boot: None, capfd: pytest.CaptureFixture[str])` — pytest discovery.
  - L430 `during(server: tuple[str, int])` — test_upstream_observer@407,421,434.

#### tests/dns_proxy/test_unbound_shim.py

- L20 `PFB_UNBOUND` — test_unbound_shim@26.
- L21 `STUB` — test_unbound_shim@35.
- L24 `_names_pfb_unbound_expects_injected()` — test_unbound_shim@57,66. Branches: 26, 27, 28, 29.
- L34 `_load_stub()` — test_unbound_shim@63.
- L43 `_clean_registry()` — implicit, literal lookup, or no static reader.
- L49 `_qstate(name: str='blocked.example.', qtype: int=shim.RR_TYPE_A, ip: str='192.0.2.10')` — test_unbound_shim@113,133,147,152,163,176,181,186,204,211,223,239,250,258,307.
- L56 `test_every_name_pfb_unbound_expects_is_provided()` — pytest discovery.
- L62 `test_constants_carry_the_values_of_the_repo_stub()` — pytest discovery.
- L72 `test_log_functions_write_to_the_real_stderr(monkeypatch: pytest.MonkeyPatch)` — pytest discovery.
- L84 `test_register_inplace_callbacks_store_the_callable_per_kind()` — pytest discovery.
  - L85 `callback(*_args: Any, **_kwargs: Any)` — test_upstream_observer@61, test_unbound_shim@90,91,92,93,94,98,99,100,101,102,132,162, unbound_shim@97,349,353,362,365.
- L106 `_retained()` — test_unbound_shim@114,120.
- L111 `test_the_cache_calls_are_no_ops_that_remember_nothing()` — pytest discovery.
- L123 `test_reply_callback_gets_the_client_address_in_repinfo()` — pytest discovery.
  - L126 `callback(qinfo: Any, qstate: Any, rep: Any, rcode: int, edns: Any, opts: Any, region: Any, **kwargs: Any)` — test_upstream_observer@61, test_unbound_shim@90,91,92,93,94,98,99,100,101,102,132,162, unbound_shim@97,349,353,362,365.
- L139 `test_a_raising_reply_callback_is_logged_not_propagated(monkeypatch: pytest.MonkeyPatch)` — pytest discovery.
  - L143 `boom(*_args: Any, **_kwargs: Any)` — test_unbound_shim@146,175.
- L151 `test_firing_a_kind_nobody_registered_is_a_no_op()` — pytest discovery.
- L155 `test_query_response_callback_gets_the_qstate_and_the_response_as_pythonmod_passes_them()` — pytest discovery.
  - L158 `callback(qstate: Any, response: Any, **kwargs: Any)` — test_upstream_observer@61, test_unbound_shim@90,91,92,93,94,98,99,100,101,102,132,162, unbound_shim@97,349,353,362,365.
- L168 `test_a_raising_query_response_callback_is_logged_not_propagated(monkeypatch: pytest.MonkeyPatch)` — pytest discovery.
  - L172 `boom(*_args: Any, **_kwargs: Any)` — test_unbound_shim@146,175.
- L180 `test_firing_query_response_with_nobody_registered_is_a_no_op()` — pytest discovery.
- L184 `test_an_edns_option_reads_as_pythonmod_shows_it_to_the_module()` — pytest discovery.
- L194 `test_query_info_exposes_what_the_module_reads()` — pytest discovery.
- L203 `test_qstate_exposes_client_address_through_the_mesh_reply_list()` — pytest discovery.
- L210 `test_qstate_starts_unfinished_and_ext_state_is_indexable_per_module()` — pytest discovery.
- L222 `test_dnsmessage_builds_rrsets_in_unbounds_rr_data_layout()` — pytest discovery.
- L238 `test_rrsets_past_the_end_read_as_none_like_the_swig_wrapper()` — pytest discovery.
- L249 `test_dnsmessage_with_an_unencodable_rr_fails_without_touching_return_msg()` — pytest discovery.
- L257 `test_dnsmessage_aa_flag_marks_the_reply_authoritative()` — pytest discovery.
- L265 `test_upstream_reply_becomes_return_msg_with_uncompressed_cname_rdata()` — pytest discovery.
- L288 `test_upstream_edns_is_removed_from_the_message_like_createresponse_does()` — pytest discovery.
- L294 `test_rrsig_is_attached_to_the_rrset_it_covers()` — pytest discovery.
- L306 `test_replacement_message_keeps_the_sections_the_proxy_will_encode()` — pytest discovery.
- L318 `test_install_injects_names_before_import_and_uninstall_restores(tmp_path: Path, monkeypatch: pytest.MonkeyPatch)` — pytest discovery. Branches: 332.
- L346 `test_install_failure_leaves_nothing_behind(tmp_path: Path, monkeypatch: pytest.MonkeyPatch)` — pytest discovery.

#### tests/dns_proxy/test_unbound_clause_shape.py

- L22 `REPO` — test_unbound_clause_shape@23.
- L23 `MOVE_TEST` — test_unbound_clause_shape@53.
- L26 `PREAMBLE` — test_unbound_clause_shape@121,130.
- L46 `LOOPBACK_V4` — test_unbound_clause_shape@65,66.
- L47 `LOOPBACK_V6` — test_unbound_clause_shape@67,68.
- L48 `LISTEN` — test_unbound_clause_shape@74.
- L51 `_our_clause()` — test_unbound_clause_shape@114,130.
- L61 `_sockets(container: str)` — test_unbound_clause_shape@122,131. Branches: 64, 71, 74.
- L80 `_unbound(conf_dir: Path)` — test_unbound_clause_shape@121,130. Branches: 83, 85, 87, 97, 100.
- L108 `_conf_dir(tmp_path: Path, text: str)` — test_unbound_clause_shape@121,130.
- L113 `test_clause_text_is_the_one_the_php_move_pins()` — pytest discovery.
- L119 `test_without_our_clause_unbound_holds_loopback_53(tmp_path: Path)` — pytest discovery.
- L128 `test_with_our_clause_unbound_holds_only_loopback_5353_and_5354(tmp_path: Path)` — pytest discovery.

#### tests/dns_proxy/test_safesearch.py

- L32 `CLIENT` — test_upstream_observer@75,114,174,198,324, test_safesearch@100, test_no_module@55, test_frontend_e2e@49,107,124,172,184,245.
- L33 `DUCK` — test_safesearch@36,40,41,56,123,129,131,133,148,159,177,184,187,245,246,249,273,276,287.
- L34 `TARGET` — test_safesearch@36,43,44,130,131,139,140,153,238,246,283,287.
- L35 `VIP4` — test_safesearch@193, test_no_module@279, test_integration_unbound@265,309,375,473, test_frontend_e2e@75,182,423,502, test_dot@258.
- L36 `CNAME_TO_TARGET` — test_safesearch@130,283.
- L37 `TARGET_A` — test_safesearch@117,140,283.
- L38 `TARGET_AAAA` — test_safesearch@117.
- L39 `ZONE` — test_safesearch@122,137,147,158,176,183,186,192,201,214,220,244,258,268, test_no_module@77,106,114,115,127,140,160,170,177,204,254, test_hostile@80,153,281, test_frontend_e2e@66,80,87,97,105,120,140,144,170,177,181,189,210,216,220,221,260,271,282,298,308,403,424,435,458, test_dot@238,260, test_connection_limits@195,228,322.
- L64 `TargetTroubles()` — test_safesearch@201.
  - L67 `answer(self, wire: bytes)` — test_unbound_shim@226,252,260,309,311, test_safesearch@68,78,186,238, test_no_module@115,140,170,294, test_hostile@270, test_frontend_e2e@144,181,189,221,424, test_dot@260, test_connection_limits@329, frontend_helpers@125,155,211,232, unbound_shim@242,243,279, pfb_dns_proxy@260,394,397, pfb_unbound@1256,1257,7301,7368,7453,7457,7501,7636,7640,7644. Branches: 70.
  - L74 `__call__(self, wire: bytes)` — implicit, literal lookup, or no static reader. Branches: 75.
- L82 `cache_calls(ss_booted: Booted)` — test_safesearch@133.
  - L88 `store(qstate: Any, qinfo: Any, msgrep: Any, is_referral: int)` — test_safesearch@95.
  - L92 `invalidate(qstate: Any, qinfo: Any)` — test_safesearch@96.
- L100 `_resolve(booted: Booted, wire: bytes, forward: Any, client: str=CLIENT)` — test_safesearch@123,137,149,159,177,185,192,202,214,220,245,259, test_no_module@78,88,100,108,116, test_frontend_e2e@68,80,88,97,105,121,129,142,166,170,179,189,200,210,216,222,223,232,243,252,261,271,282,298,308,329.
- L105 `_answers(reply: dnswire.Message)` — test_safesearch@130,138,193,209,215,221,283, test_integration_unbound@265,266,286,309,324,349,375,376,406,431,444,473,474, test_frontend_e2e@75,131,145,182,423,502.
- L109 `_asked(unbound: FakeUnbound)` — test_safesearch@131,187,210,246,260,277.
- L119 `test_cname_is_chased_and_the_client_gets_the_cname_plus_the_targets_address(ss_booted: Booted, cache_calls: list[tuple[Any, ...]], qtype: int, address: bytes)` — pytest discovery.
- L136 `test_the_www_variant_of_a_safesearch_name_is_redirected_too(ss_booted: Booted)` — pytest discovery.
- L144 `test_the_first_upstream_query_is_the_clients_own_bytes_and_the_chase_is_a_fresh_recursive_one(ss_booted: Booted)` — pytest discovery.
- L157 `test_the_chase_has_no_edns_when_the_client_has_none(ss_booted: Booted)` — pytest discovery.
- L163 `_dnssec_ok_bits(wire: bytes)` — test_safesearch@178,179.
- L173 `test_the_chase_carries_the_clients_dnssec_ok_bit_or_no_opt_at_all(ss_booted: Booted, client_edns: bool, client_do: bool, chase: list[bool])` — pytest discovery. Branches: 178.
- L182 `test_other_query_types_for_a_safesearch_name_are_relayed_untouched(ss_booted: Booted)` — pytest discovery.
- L190 `test_a_target_the_dnsbl_blocks_gets_the_block_answer_for_the_safesearch_name(ss_booted: Booted)` — pytest discovery.
- L200 `test_a_chase_without_an_address_gets_the_baked_address(ss_booted: Booted, name: str)` — pytest discovery.
- L213 `test_aaaa_without_an_address_gets_the_baked_v6(ss_booted: Booted)` — pytest discovery.
- L218 `test_no_chased_address_and_no_baked_address_leaves_the_client_the_lone_cname(ss_booted: Booted)` — pytest discovery.
- L230 `test_a_module_that_keeps_asking_for_restarts_gets_one_chase_then_servfail(ss_booted: Booted, monkeypatch: pytest.MonkeyPatch)` — pytest discovery. Branches: 234.
  - L233 `restart_forever(id: int, event: int, qstate: Any, qdata: Any)` — test_safesearch@243. Branches: 234.
- L250 `test_a_restart_with_nothing_planted_is_servfail_without_a_chase(ss_booted: Booted, monkeypatch: pytest.MonkeyPatch, name: str)` — pytest discovery. Branches: 254.
  - L253 `restart(id: int, event: int, qstate: Any, qdata: Any)` — test_safesearch@257, test_frontend_e2e@281. Branches: 254.
- L266 `test_the_chase_reaches_unbound_behind_the_same_proxyv2_header_as_the_clients_query(ss_booted: Booted)` — pytest discovery. Branches: 272, 282.
  - L267 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 272.

#### tests/dns_proxy/test_proxyv2.py

- L8 `SIGNATURE` — test_proxyv2@11,12,13,14,18, proxyv2@19.
- L11 `IPV4_UDP` — test_proxyv2@22,38.
- L12 `IPV4_TCP` — test_proxyv2@26.
- L13 `IPV6_UDP` — test_proxyv2@30.
- L14 `IPV6_TCP` — test_proxyv2@34,38.
- L17 `test_signature_constant()` — pytest discovery.
- L21 `test_ipv4_udp()` — pytest discovery.
- L25 `test_ipv4_tcp()` — pytest discovery.
- L29 `test_ipv6_udp()` — pytest discovery.
- L33 `test_ipv6_tcp()` — pytest discovery.
- L37 `test_length_field_counts_everything_after_the_fixed_16_bytes()` — pytest discovery. Branches: 38.
- L43 `test_mixed_address_families_are_rejected()` — pytest discovery.
- L48 `test_non_address_host_is_rejected()` — pytest discovery.

#### tests/dns_proxy/test_privilege_drop.py

- L33 `NO_SUCH_USER` — test_privilege_drop@120,130.
- L34 `NEEDS_ROOT` — test_privilege_drop@206,254.
- L39 `test_user_defaults_to_no_drop()` — pytest discovery.
- L48 `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one(no_module: bool, module_dir: Path, tmp_path: Path, certificate: tuple[bytes, bytes], monkeypatch: pytest.MonkeyPatch)` — pytest discovery. Branches: 64, 94, 99, 113.
  - L62 `spy(name: str, real: Callable[..., Any])` — test_privilege_drop@82,83, test_hostile@314, test_frontend_e2e@119, test_dot@165,206. Branches: 64.
    - L63 `wrapper(*args: Any, **kwargs: Any)` — test_privilege_drop@67. Branches: 64.
  - L69 `record(name: str)` — test_privilege_drop@85,86,87, test_frontend_e2e@321, pfb_unbound@1071,1073,1108,1114,1122,1123,1127,1128,1148,1149,3426,3433.
  - L74 `boot_without_log_files(directory: str)` — test_upstream_observer@388, test_privilege_drop@84, test_no_module@245, test_listen_errors@62, test_frontend_e2e@485, test_dot@235.
  - L89 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 94, 99.
- L121 `test_an_unknown_or_empty_user_exits_1_before_anything_is_bound(name: str, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str])` — pytest discovery.
- L131 `test_an_unknown_or_empty_user_makes_the_real_process_exit_1(tmp_path: Path, name: str)` — pytest discovery.
- L144 `test_a_drop_the_os_refuses_exits_1_with_a_message_before_the_module_boots(failing: str, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str])` — pytest discovery. Branches: 150, 151.
  - L147 `refuse(*_args: Any)` — test_privilege_drop@151, test_dot@204.
- L161 `_interpreter_for(user: str)` — test_privilege_drop@210,262. Branches: 164, 165, 173, 175.
- L180 `_module_dir_for_any_user()` — test_privilege_drop@211. Branches: 184.
- L196 `_status_ids(pid: int)` — test_privilege_drop@232,264. Branches: 199, 201.
- L208 `test_the_real_process_serves_as_the_named_user_and_its_files_belong_to_that_user(user: str)` — pytest discovery. Branches: 217, 221, 223, 239, 242.
- L256 `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir(user: str, tmp_path: Path)` — pytest discovery.

#### tests/dns_proxy/test_no_module.py

- L37 `CLIENT` — test_upstream_observer@75,114,174,198,324, test_safesearch@100, test_no_module@55, test_frontend_e2e@49,107,124,172,184,245.
- L38 `VIP4` — test_safesearch@193, test_no_module@279, test_integration_unbound@265,309,375,473, test_frontend_e2e@75,182,423,502, test_dot@258.
- L39 `BLOCKED_ADDRESS` — test_no_module@142,280,306.
- L40 `ZONE` — test_safesearch@122,137,147,158,176,183,186,192,201,214,220,244,258,268, test_no_module@77,106,114,115,127,140,160,170,177,204,254, test_hostile@80,153,281, test_frontend_e2e@66,80,87,97,105,120,140,144,170,177,181,189,210,216,220,221,260,271,282,298,308,403,424,435,458, test_dot@238,260, test_connection_limits@195,228,322.
- L46 `MODULE_ANSWERED` — test_no_module@73.
- L53 `_resolve(module: Any, wire: bytes, forward: Any)` — test_safesearch@123,137,149,159,177,185,192,202,214,220,245,259, test_no_module@78,88,100,108,116, test_frontend_e2e@68,80,88,97,105,121,129,142,166,170,179,189,200,210,216,222,223,232,243,252,261,271,282,298,308,329.
- L58 `_framed(wire: bytes)` — test_no_module@183, test_connection_limits@89,164.
- L62 `_Collector()` — test_no_module@207, test_hostile@158.
  - L63 `__init__(self)` — test_connection_limits@37, frontend_constants@61, pfb_unbound@3422. Fields: replies.
  - L66 `datagram_received(self, data: bytes, addr: Any)` — implicit, literal lookup, or no static reader.
- L74 `test_a_query_the_module_would_answer_itself_goes_to_unbound_untouched_without_a_module(booted: Booted, wire: bytes)` — pytest discovery.
  - L84 `forward(sent: bytes)` — test_safesearch@102, test_no_module@55,88, test_hostile@80, test_frontend_e2e@51,166,200,243, pfb_dns_proxy@338,348,360,376,400,582.
- L93 `test_unbound_not_answering_is_a_servfail_for_the_query_with_one_warning_naming_it(capfd: pytest.CaptureFixture[str])` — pytest discovery.
  - L96 `silent(_wire: bytes)` — test_no_module@100, test_frontend_e2e@232,329, frontend_helpers@184,231.
- L105 `test_a_query_without_a_question_gets_formerr_and_never_reaches_unbound()` — pytest discovery.
- L113 `test_a_response_packet_is_dropped_and_never_reaches_unbound()` — pytest discovery.
- L123 `test_udp_and_tcp_forward_a_listed_name_with_the_real_client_in_the_proxyv2_header()` — pytest discovery. Branches: 130.
  - L126 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 130.
- L150 `test_dot_forwards_a_listed_name_with_the_tls_client_in_the_proxyv2_header(tmp_path: Path, certificate: tuple[bytes, bytes])` — pytest discovery. Branches: 163.
  - L159 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 163.
- L175 `test_tcp_clients_over_the_cap_are_closed_unread_without_a_module()` — pytest discovery. Branches: 182, 186, 188, 193.
  - L176 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 182, 186, 188, 193.
- L200 `test_udp_queries_over_the_in_flight_cap_are_dropped_without_a_module(monkeypatch: pytest.MonkeyPatch)` — pytest discovery. Branches: 211.
  - L201 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 211.
- L226 `test_no_module_is_off_unless_asked_for()` — pytest discovery.
- L232 `boots(module_dir: Path, monkeypatch: pytest.MonkeyPatch)` — test_no_module@293.
  - L237 `boot_without_log_files(directory: str)` — test_upstream_observer@388, test_privilege_drop@84, test_no_module@245, test_listen_errors@62, test_frontend_e2e@485, test_dot@235.
- L249 `_serve_and_ask(argv: list[str], wire: bytes)` — test_no_module@292,305. Branches: 260, 262, 264.
  - L253 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 260, 262, 264.
- L283 `test_the_module_boots_and_the_observer_socket_exists_only_with_a_module(extra: list[str], booted_from_module_dir: bool, observer: bool, forwarded: int, answer: bytes, module_dir: Path, boots: list[str])` — pytest discovery. Branches: 293.
- L298 `test_serve_starts_and_forwards_with_no_pfb_unbound_py_in_the_module_dir(where: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch)` — pytest discovery. Branches: 303.
- L310 `test_the_real_process_starts_with_no_module_dir_forwards_and_stops_cleanly_on_sigterm(tmp_path: Path)` — pytest discovery.

#### tests/dns_proxy/test_listen_errors.py

- L29 `IN_USE` — test_listen_errors@101,134,153,172,209,227.
- L30 `NOT_ON_THIS_BOX` — test_listen_errors@102,210,228.
- L31 `SKIPPED` — test_listen_errors@122,134,153,172,209,210,227,228.
- L32 `NONE_BOUND` — test_listen_errors@211,229.
- L33 `DOT_OFF` — test_listen_errors@197.
- L34 `DNSBL_VIP4` — test_listen_errors@120,171,194.
- L38 `busy_port()` — test_listen_errors@115,119,122,129,133,134,204,209,210,220,227,228.
- L45 `no_boot(monkeypatch: pytest.MonkeyPatch)` — implicit, literal lookup, or no static reader.
- L51 `quiet_boot(module_dir: Path, monkeypatch: pytest.MonkeyPatch)` — implicit, literal lookup, or no static reader.
  - L55 `boot_without_log_files(directory: str)` — test_upstream_observer@388, test_privilege_drop@84, test_no_module@245, test_listen_errors@62, test_frontend_e2e@485, test_dot@235.
- L65 `_serve(argv: list[str])` — test_listen_errors@117,131,149,168,192, frontend_helpers@143. Branches: 73, 75, 77.
  - L69 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 73, 75, 77.
- L89 `_skip_lines(stderr: str)` — test_listen_errors@122,134,153,172.
- L93 `_dot_config(directory: Path, certificate: tuple[bytes, bytes], tls_port: int)` — test_listen_errors@146,165.
- L100 `UNBINDABLE` — test_listen_errors@106.
- L107 `test_an_address_that_cannot_bind_is_skipped_with_one_line_and_the_others_are_served(host: str, reason: str, busy_port: int, module_dir: Path, quiet_boot: None, capfd: pytest.CaptureFixture[str])` — pytest discovery.
- L126 `test_an_address_that_cannot_bind_is_skipped_wherever_it_is_in_the_list(busy_port: int, module_dir: Path, quiet_boot: None, capfd: pytest.CaptureFixture[str])` — pytest discovery.
- L137 `test_a_dot_address_that_cannot_bind_is_skipped_and_the_other_dot_addresses_are_served(tmp_path: Path, module_dir: Path, certificate: tuple[bytes, bytes], quiet_boot: None, capfd: pytest.CaptureFixture[str])` — pytest discovery.
- L156 `test_dot_that_binds_nowhere_does_not_stop_the_plain_listeners(tmp_path: Path, module_dir: Path, certificate: tuple[bytes, bytes], quiet_boot: None, capfd: pytest.CaptureFixture[str])` — pytest discovery.
- L180 `test_a_dot_setup_that_cannot_be_served_is_one_error_line_and_plain_dns_keeps_serving(tmp_path: Path, module_dir: Path, quiet_boot: None, capfd: pytest.CaptureFixture[str], config_kwargs: dict[str, Any], reason: str)` — pytest discovery.
- L201 `test_when_no_address_binds_each_is_logged_once_and_it_exits_1_without_booting(busy_port: int, no_boot: None, capfd: pytest.CaptureFixture[str])` — pytest discovery.
- L215 `test_the_real_process_exits_1_with_one_line_per_address_when_none_can_be_bound(busy_port: int, tmp_path: Path)` — pytest discovery.

#### tests/dns_proxy/test_integration_unbound.py

- L43 `IMAGE` — test_unbound_clause_shape@85,86,89,95, test_integration_unbound@177,178,191.
- L44 `DOCKERFILE` — test_unbound_clause_shape@86, test_integration_unbound@178.
- L49 `BUILD_TIMEOUT` — test_unbound_clause_shape@86, test_integration_unbound@178.
- L50 `ALLOWED_CLIENT` — test_integration_unbound@260,261,267,278,288,306,310,312,321,328,329,368,398,408,443,445,578,579,589,602,604,609,626,629,635,665.
- L51 `ALLOWED_CLIENT_TCP` — test_integration_unbound@279,287,346,350,369,377,399,407,427,432,603,610,628.
- L52 `REFUSED_CLIENT` — test_integration_unbound@94,293,294.
- L53 `VIP4` — test_safesearch@193, test_no_module@279, test_integration_unbound@265,309,375,473, test_frontend_e2e@75,182,423,502, test_dot@258.
- L54 `T` — test_upstream_observer@391,397, test_integration_unbound@231,232,233.
- L58 `AUTHORITATIVE` — test_integration_unbound@182.
- L71 `_conf(port: int, authoritative_port: int, *, observer: bool=False)` — test_integration_unbound@185. Branches: 77, 78.
- L101 `LogTail()` — test_unbound_clause_shape@99, test_integration_unbound@157,196.
  - L104 `__init__(self, container: str)` — test_connection_limits@37, frontend_constants@61, pfb_unbound@3422. Fields: _cond, _proc, _thread, lines.
  - L116 `_pump(self)` — test_integration_unbound@113. Branches: 118.
  - L123 `mark(self)` — test_upstream_observer@122,147,268,279, test_safesearch@116,168,199,249, test_privilege_drop@34,47,120,130,143,207,255, test_no_module@73,276,297, test_listen_errors@106,175, test_integration_unbound@257,267,275,287,303,310,318,328,332,343,350,362,377,392,407,421,432,439,445,451,452,464,479,568,569,650, test_hostile@101,116,386, test_frontend_e2e@336, test_dot@64,94,182,265, test_dnswire@119,139,161,189, test_connection_limits@422.
  - L127 `wait_for(self, needle: str, *, since: int=0)` — test_upstream_observer@305,410, test_unbound_clause_shape@101, test_privilege_drop@100,103, test_no_module@184,187,214,271, test_listen_errors@84, test_integration_unbound@130,198,267,287,310,328,350,377,407,432,445,479,565, test_hostile@230,231,290,291, test_frontend_e2e@444,445,495,499, test_dot@247,254, test_connection_limits@63,91,92,99,119,142,343,368,396, frontend_helpers@255,264,268,269,289,301,313, frontend_constants@72, dot_helpers@102,108,109,120, pfb_dns_proxy@539,540,546,625,647,653,654. Branches: 130.
  - L134 `close(self)` — test_upstream_observer@69, test_unbound_clause_shape@105, test_privilege_drop@243, test_no_module@192,194,217, test_integration_unbound@194,202,203, test_hostile@170,232,276,293,369, test_frontend_e2e@446, test_connection_limits@130,147,167,203,206,210,237,266,332,347,375,403, frontend_helpers@53,170,200,201,217,257,272,292,317,352, dot_helpers@112, pfb_upstream_observer@62, pfb_dns_proxy@197,222,454,489,491,493,497,513,528,550,551,629,656,663,739, pfb_unbound@959,984,1016,1034,1040,1183,1203,1290,1310,2970,3964.
- L140 `_docker(*args: str, stdin: str | None=None, timeout: float=120)` — test_unbound_clause_shape@70,82,85,86,89,93,104, test_integration_unbound@174,177,178,189,201. Branches: 141, 145.
- L149 `_free_port()` — test_integration_unbound@183,360,419.
- L155 `RunningUnbound()` — test_integration_unbound@173,199,207,213,222,231,255,273,291,302,316,341,354,390,413,437,454,571,594,614,656.
  - L156 `__init__(self, port: int, tail: LogTail, authoritative: FakeAuthoritative, conf_dir: Path, observed: bool)` — test_connection_limits@37, frontend_constants@61, pfb_unbound@3422. Fields: authoritative, conf_dir, observed, port, tail, verdicts, zone.
  - L168 `socket_path(self)` — test_integration_unbound@237.
- L173 `_run_unbound(tmp_path_factory: pytest.TempPathFactory, *, observer: bool)` — test_integration_unbound@209,215. Branches: 175, 177, 179, 186, 193, 197.
- L207 `unbound(tmp_path_factory: pytest.TempPathFactory)` — test_safesearch@110,123,131,149,150,151,159,160,177,178,179,185,187,202,210,245,246,259,260,269,277, test_integration_unbound@162,163,223,227,234,236,237,257,264,267,275,282,287,297,303,308,310,318,323,328,343,348,350,362,365,377,392,395,407,421,424,432,439,440,445,463,464,469,479,620,662,667, test_hostile@270, test_frontend_e2e@68,76,88,92,121,123,142,143,179,180,222,223,224,261,262,406, frontend_helpers@136,155,183,211,232, dot_helpers@83, pfsense_dot@73,75,84.
- L213 `observed_unbound(tmp_path_factory: pytest.TempPathFactory)` — test_integration_unbound@574,575,582,598,599,607,618,619,620,633.
- L218 `AUTHORITATIVE_DELAY` — test_integration_unbound@223.
- L222 `slow_authoritative(unbound: RunningUnbound)` — implicit, literal lookup, or no static reader. Branches: 224.
- L230 `_through_frontend(booted: Booted, unbound: RunningUnbound, scenario: Callable[[tuple[str, int]], Awaitable[T]])` — test_integration_unbound@264,282,297,308,323,348,469,582,607,633,667. Branches: 236, 238.
  - L233 `main()` — test_privilege_drop@126,153, test_listen_errors@206, test_integration_unbound@243,374,404,431, pfb_dns_proxy@775. Branches: 236, 238.
- L246 `_answers(wire: bytes)` — test_safesearch@130,138,193,209,215,221,283, test_integration_unbound@265,266,286,309,324,349,375,376,406,431,444,473,474, test_frontend_e2e@75,131,145,182,423,502.
- L250 `_dnsbl_rows(booted: Booted)` — test_integration_unbound@269,311,380,481,558.
- L254 `test_blocked_name_is_answered_by_the_proxy_and_unbound_never_logs_it(booted: Booted, unbound: RunningUnbound)` — pytest discovery.
  - L259 `scenario(server: tuple[str, int])` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406.
- L272 `test_allowed_name_carries_unbounds_answer_and_unbounds_log_shows_the_real_client(booted: Booted, unbound: RunningUnbound)` — pytest discovery. Branches: 283.
  - L277 `scenario(server: tuple[str, int])` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406.
- L291 `test_client_in_a_refused_subnet_gets_refused_through_the_proxy(booted: Booted, unbound: RunningUnbound)` — pytest discovery.
  - L292 `scenario(server: tuple[str, int])` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406.
- L302 `test_cname_chain_reaching_a_blocked_name_gets_the_block_answer(booted: Booted, unbound: RunningUnbound)` — pytest discovery.
  - L305 `scenario(server: tuple[str, int])` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406.
- L315 `test_safesearch_cname_redirect_gives_the_client_the_cname_and_the_chased_address(ss_booted: Booted, unbound: RunningUnbound)` — pytest discovery.
  - L320 `scenario(server: tuple[str, int])` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406.
- L340 `test_safesearch_target_without_an_address_gets_the_modules_baked_address(ss_booted: Booted, unbound: RunningUnbound, name: str, target: str, baked: str)` — pytest discovery.
  - L345 `scenario(server: tuple[str, int])` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406.
- L353 `test_dot_client_gets_dnsbl_and_unbound_answers_and_unbounds_log_shows_the_tls_client(booted: Booted, unbound: RunningUnbound, tmp_path: Path)` — pytest discovery. Branches: 367.
  - L364 `main()` — test_privilege_drop@126,153, test_listen_errors@206, test_integration_unbound@243,374,404,431, pfb_dns_proxy@775. Branches: 367.
- L389 `test_without_a_module_a_listed_name_is_answered_by_unbound_and_its_log_shows_the_real_client(unbound: RunningUnbound)` — pytest discovery. Branches: 397, 405.
  - L394 `main()` — test_privilege_drop@126,153, test_listen_errors@206, test_integration_unbound@243,374,404,431, pfb_dns_proxy@775. Branches: 397.
- L412 `test_without_a_module_dot_forwards_a_listed_name_and_unbounds_log_shows_the_tls_client(unbound: RunningUnbound, tmp_path: Path)` — pytest discovery. Branches: 426.
  - L423 `main()` — test_privilege_drop@126,153, test_listen_errors@206, test_integration_unbound@243,374,404,431, pfb_dns_proxy@775. Branches: 426.
- L436 `test_the_real_process_starts_with_no_pfb_unbound_py_and_forwards_to_a_real_unbound(unbound: RunningUnbound, tmp_path: Path)` — pytest discovery.
- L448 `ROUNDS` — test_integration_unbound@461.
- L453 `test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer(gp_booted: Booted, unbound: RunningUnbound, slow_authoritative: None, transport: str, filtered_first: bool)` — pytest discovery. Branches: 459, 460, 462, 471, 478.
  - L466 `scenario(server: tuple[str, int])` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406.
- L492 `NULL_ADDRESS` — test_integration_unbound@517,524,538.
- L493 `REAL_ADDRESS` — test_integration_unbound@536,539.
- L494 `SENTINEL` — test_integration_unbound@575,599,619.
- L498 `Signature()` — test_integration_unbound@506,507,508,509,510,513,516,519,520,523,526,529,532,535,538,539,540,543,571.
  - L499 `verdict` — test_integration_unbound@574,662, frontend_helpers@88,89,91,95,96,117,118, pfb_unbound@2617,2619,2621,2653,2655,2657,2659,6956,6963,6969,6970,6974,6978.
  - L500 `block` — test_integration_unbound@585,588,609,610.
  - L501 `retried` — test_integration_unbound@590.
- L505 `SIGNATURES` — test_integration_unbound@569.
- L551 `_fresh(prefix: str)` — test_integration_unbound@573,596,617,661.
- L556 `_upstream_blocks(booted: Booted, name: str)` — test_upstream_observer@194,213,219,224,274,276,290,305,306, test_integration_unbound@565,584,609,610,635.
- L562 `_logged_through(booted: Booted, name: str)` — test_integration_unbound@580,605,630.
- L570 `test_each_upstream_signature_is_logged_as_the_module_logs_it_inside_unbound(fwd_booted: Booted, observed_unbound: RunningUnbound, signature: Signature, edns: bool)` — pytest discovery. Branches: 585.
  - L577 `scenario(server: tuple[str, int])` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406.
- L593 `test_an_upstream_block_is_logged_for_the_client_that_asked_over_udp_and_over_tcp(fwd_booted: Booted, observed_unbound: RunningUnbound)` — pytest discovery. Branches: 597.
  - L601 `scenario(server: tuple[str, int])` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406.
- L613 `test_an_upstream_block_is_logged_once_when_unbound_fetched_it_not_for_each_client_it_answers(fwd_booted: Booted, observed_unbound: RunningUnbound)` — pytest discovery.
  - L622 `asked_upstream()` — test_integration_unbound@627,634.
  - L625 `scenario(server: tuple[str, int])` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406.
- L638 `_ede_codes(message: dnswire.Message)` — test_integration_unbound@668. Branches: 640, 641, 642, 644.
- L655 `test_unbound_hides_the_upstream_signals_from_the_proxy_which_is_why_the_observer_exists(fwd_booted: Booted, unbound: RunningUnbound, verdict: UpstreamVerdict)` — pytest discovery.
  - L664 `scenario(server: tuple[str, int])` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406.

#### tests/dns_proxy/test_hostile.py

- L36 `QTC` — test_hostile@51,55,62,67,103,120.
- L37 `ZONE` — test_safesearch@122,137,147,158,176,183,186,192,201,214,220,244,258,268, test_no_module@77,106,114,115,127,140,160,170,177,204,254, test_hostile@80,153,281, test_frontend_e2e@66,80,87,97,105,120,140,144,170,177,181,189,210,216,220,221,260,271,282,298,308,403,424,435,458, test_dot@238,260, test_connection_limits@195,228,322.
- L38 `SLOW` — test_hostile@93,113.
- L41 `_hdr(qd: int=0, an: int=0, ns: int=0, ar: int=0, *, flags: int=256, qid: int=43981)` — test_hostile@51,62,67,103,120, test_dnswire@46,50,81,91,96,103,105,169,174,179,186,192,204,206,217,223,232,239.
- L45 `_null_rr(owner: bytes)` — test_hostile@71,120.
- L49 `_chain_of_questions(count: int)` — test_hostile@103. Branches: 53.
- L60 `_wide_name_questions(count: int)` — test_hostile@103.
- L65 `_pointer_chain_rrs(count: int)` — test_hostile@92,97. Branches: 69.
- L76 `_resolve_timed(booted: Booted, wire: bytes, forward: Any=None)` — test_hostile@109,121,132,316.
  - L77 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406.
- L89 `test_a_chain_of_200_compression_pointers_is_rejected_in_milliseconds()` — pytest discovery.
- L96 `test_a_chain_of_100_compression_pointers_is_still_a_name()` — pytest discovery.
- L106 `test_a_query_without_exactly_one_question_gets_a_header_only_formerr_without_being_parsed(booted: Booted, bomb: bytes)` — pytest discovery.
- L117 `test_a_query_carrying_more_than_8_other_records_gets_a_header_only_formerr(booted: Booted, extra: int, formerr: bool)` — pytest discovery.
- L130 `test_a_truncated_packet_with_qr_set_is_dropped_not_answered_with_formerr(booted: Booted)` — pytest discovery.
- L138 `_Collector()` — test_no_module@207, test_hostile@158.
  - L139 `__init__(self)` — test_connection_limits@37, frontend_constants@61, pfb_unbound@3422. Fields: replies.
  - L142 `datagram_received(self, data: bytes, addr: Any)` — implicit, literal lookup, or no static reader.
- L146 `test_udp_queries_beyond_the_in_flight_limit_are_dropped_with_one_log_line(booted: Booted, monkeypatch: pytest.MonkeyPatch)` — pytest discovery. Branches: 162, 163, 165.
  - L152 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 162, 163, 165.
- L179 `test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail(booted: Booted, monkeypatch: pytest.MonkeyPatch)` — pytest discovery. Branches: 189, 197.
  - L188 `out_of_descriptors(self: Any, factory: Any, *args: Any, **kwargs: Any)` — test_hostile@196. Branches: 189.
  - L193 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 197.
- L209 `test_a_tcp_client_that_stops_reading_loses_its_connection(booted: Booted, monkeypatch: pytest.MonkeyPatch)` — pytest discovery. Branches: 214, 226.
  - L213 `drain_that_never_finishes_on_the_server_side(self: asyncio.StreamWriter)` — test_hostile@225. Branches: 214.
  - L220 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 226.
- L243 `test_a_hung_test_is_failed_by_the_alarm_instead_of_stalling_the_run(tmp_path: Path)` — pytest discovery.
- L262 `_AnswersOnceThenCloses()` — test_hostile@281.
  - L265 `_tcp_client(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter)` — test_connection_limits@42,306, frontend_helpers@192, pfb_dns_proxy@477. Branches: 266, 273.
- L279 `test_an_upstream_tcp_connection_unbound_closed_while_idle_is_reopened_once(booted: Booted)` — pytest discovery. Branches: 284, 287.
  - L280 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 284, 287.
- L306 `test_the_question_class_reaches_the_module(booted: Booted, monkeypatch: pytest.MonkeyPatch)` — pytest discovery.
  - L310 `spy(id: int, event: int, qstate: Any, qdata: Any)` — test_privilege_drop@82,83, test_hostile@314, test_frontend_e2e@119, test_dot@165,206.
- L320 `test_a_name_first_written_beyond_the_14_bit_pointer_range_is_never_a_pointer_target()` — pytest discovery.
- L333 `_ScriptedUnbound()` — test_hostile@361.
  - L336 `__init__(self, script: Callable[[dnswire.Message], list[bytes]])` — test_connection_limits@37, frontend_constants@61, pfb_unbound@3422. Fields: script, transport.
  - L340 `connection_made(self, transport: asyncio.BaseTransport)` — implicit, literal lookup, or no static reader. Fields: transport.
  - L343 `datagram_received(self, data: bytes, addr: Any)` — implicit, literal lookup, or no static reader. Branches: 345.
- L349 `_reply_for(query: dnswire.Message, qid: int, address: str)` — test_hostile@378,379,391.
- L356 `_asked_over_udp(booted: Booted, script: Callable[[dnswire.Message], list[bytes]])` — test_hostile@381,394. Branches: 365.
  - L359 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 365.
- L374 `test_upstream_replies_with_another_id_or_under_2_bytes_are_ignored_until_the_right_one_arrives(booted: Booted)` — pytest discovery.
  - L377 `script(query: dnswire.Message)` — test_hostile@337,345,361,381,394.
- L387 `test_only_upstream_replies_that_are_not_for_this_query_give_servfail_after_the_timeout(booted: Booted, kind: str)` — pytest discovery.
  - L390 `script(query: dnswire.Message)` — test_hostile@337,345,361,381,394.

#### tests/dns_proxy/test_frontend_e2e.py

- L34 `CLIENT` — test_upstream_observer@75,114,174,198,324, test_safesearch@100, test_no_module@55, test_frontend_e2e@49,107,124,172,184,245.
- L35 `VIP4` — test_safesearch@193, test_no_module@279, test_integration_unbound@265,309,375,473, test_frontend_e2e@75,182,423,502, test_dot@258.
- L36 `ZONE` — test_safesearch@122,137,147,158,176,183,186,192,201,214,220,244,258,268, test_no_module@77,106,114,115,127,140,160,170,177,204,254, test_hostile@80,153,281, test_frontend_e2e@66,80,87,97,105,120,140,144,170,177,181,189,210,216,220,221,260,271,282,298,308,403,424,435,458, test_dot@238,260, test_connection_limits@195,228,322.
- L49 `_resolve(booted: Booted, wire: bytes, forward: Any, client: str=CLIENT)` — test_safesearch@123,137,149,159,177,185,192,202,214,220,245,259, test_no_module@78,88,100,108,116, test_frontend_e2e@68,80,88,97,105,121,129,142,166,170,179,189,200,210,216,222,223,232,243,252,261,271,282,298,308,329.
- L54 `_answers(reply: dnswire.Message)` — test_safesearch@130,138,193,209,215,221,283, test_integration_unbound@265,266,286,309,324,349,375,376,406,431,444,473,474, test_frontend_e2e@75,131,145,182,423,502.
- L58 `_log_rows(booted: Booted, name: str)` — test_frontend_e2e@106,146,171,183,244.
- L65 `test_blocked_name_gets_the_block_answer_and_never_reaches_unbound(booted: Booted)` — pytest discovery.
- L79 `test_blocked_aaaa_gets_the_ipv6_block_address(booted: Booted)` — pytest discovery.
- L86 `test_blocked_type_without_an_address_gets_nodata_with_soa(booted: Booted)` — pytest discovery.
- L95 `test_block_answer_keeps_the_client_case_clears_rd_and_echoes_edns(booted: Booted)` — pytest discovery.
- L104 `test_block_is_logged_with_the_feed_and_the_client_address(booted: Booted)` — pytest discovery.
- L111 `test_noaaaa_answer_is_nodata_and_fires_the_reply_callback(booted: Booted, monkeypatch: pytest.MonkeyPatch)` — pytest discovery.
  - L115 `spy(qinfo: Any, qstate: Any, rep: Any, rcode: int, edns: Any, opts: Any, region: Any, **kwargs: Any)` — test_privilege_drop@82,83, test_hostile@314, test_frontend_e2e@119, test_dot@165,206.
- L127 `test_python_control_txt_answer_round_trips_through_the_codec(booted: Booted)` — pytest discovery.
- L139 `test_allowed_name_is_forwarded_and_the_reply_relayed_byte_for_byte(booted: Booted)` — pytest discovery.
- L149 `test_unbound_reply_is_relayed_byte_for_byte_even_where_our_encoder_would_differ(booted: Booted)` — pytest discovery.
  - L163 `forward(_wire: bytes)` — test_safesearch@102, test_no_module@55,88, test_hostile@80, test_frontend_e2e@51,166,200,243, pfb_dns_proxy@338,348,360,376,400,582.
- L169 `test_forwarded_reply_is_logged_against_the_client_not_the_proxy(booted: Booted)` — pytest discovery.
- L176 `test_cname_chain_reaching_a_blocked_name_gets_the_block_answer(booted: Booted)` — pytest discovery.
- L187 `test_cname_chain_to_an_allowed_name_is_relayed_unchanged(booted: Booted)` — pytest discovery.
- L192 `test_non_query_opcode_bypasses_the_module_and_goes_to_unbound(booted: Booted)` — pytest discovery.
  - L195 `forward(wire: bytes)` — test_safesearch@102, test_no_module@55,88, test_hostile@80, test_frontend_e2e@51,166,200,243, pfb_dns_proxy@338,348,360,376,400,582.
- L208 `test_header_only_query_without_a_question_gets_formerr(booted: Booted)` — pytest discovery.
- L214 `test_query_with_a_broken_question_gets_formerr(booted: Booted)` — pytest discovery.
- L219 `test_packets_that_are_not_queries_are_dropped(booted: Booted)` — pytest discovery.
- L227 `test_unbound_not_answering_gives_servfail(booted: Booted)` — pytest discovery.
  - L228 `silent(_wire: bytes)` — test_no_module@100, test_frontend_e2e@232,329, frontend_helpers@184,231.
- L236 `test_refused_reply_without_a_question_section_is_relayed_and_logged_as_refused(booted: Booted)` — pytest discovery.
  - L240 `forward(_wire: bytes)` — test_safesearch@102, test_no_module@55,88, test_hostile@80, test_frontend_e2e@51,166,200,243, pfb_dns_proxy@338,348,360,376,400,582.
- L248 `test_unparseable_unbound_reply_gives_servfail(booted: Booted)` — pytest discovery.
  - L249 `garbage(_wire: bytes)` — test_frontend_e2e@252.
- L255 `test_module_exception_gives_servfail(booted: Booted, monkeypatch: pytest.MonkeyPatch)` — pytest discovery.
  - L256 `explode(*_args: Any)` — test_frontend_e2e@259.
- L265 `test_module_error_state_gives_servfail(booted: Booted, monkeypatch: pytest.MonkeyPatch)` — pytest discovery.
  - L266 `fail(id: int, event: int, qstate: Any, qdata: Any)` — test_upstream_observer@406, test_unbound_clause_shape@84,88,98, test_privilege_drop@124,125,152,177, test_no_module@265, test_listen_errors@47,78, test_integration_unbound@146,176,180,195, test_frontend_e2e@270, test_connection_limits@102,121, dot_helpers@35.
- L274 `test_restart_next_without_a_planted_cname_referral_gives_servfail(booted: Booted, monkeypatch: pytest.MonkeyPatch)` — pytest discovery.
  - L277 `restart(id: int, event: int, qstate: Any, qdata: Any)` — test_safesearch@257, test_frontend_e2e@281.
- L285 `test_nxdomain_return_rcode_is_a_bare_nxdomain_even_when_unbound_found_records(booted: Booted, monkeypatch: pytest.MonkeyPatch)` — pytest discovery. Branches: 291.
  - L290 `nxdomain_block(id: int, event: int, qstate: Any, qdata: Any)` — test_frontend_e2e@297. Branches: 291.
- L302 `test_finished_without_any_message_is_servfail(booted: Booted, monkeypatch: pytest.MonkeyPatch)` — pytest discovery.
  - L303 `finish_empty(id: int, event: int, qstate: Any, qdata: Any)` — test_frontend_e2e@307.
- L311 `test_servfail_goes_to_the_servfail_callback_not_the_reply_callback(booted: Booted, monkeypatch: pytest.MonkeyPatch)` — pytest discovery. Branches: 323.
  - L316 `recorder(kind: str)` — test_frontend_e2e@324.
    - L317 `record(*_args: Any, **_kwargs: Any)` — test_privilege_drop@85,86,87, test_frontend_e2e@321, pfb_unbound@1071,1073,1108,1114,1122,1123,1127,1128,1148,1149,3426,3433.
  - L326 `silent(_wire: bytes)` — test_no_module@100, test_frontend_e2e@232,329, frontend_helpers@184,231.
- L346 `test_proxy_endpoints_share_one_family_and_drop_scope_ids(client: tuple[str, int], local: tuple[str, int], expected: tuple[tuple[str, int], tuple[str, int]])` — pytest discovery.
- L352 `test_shutdown_gives_back_the_stderr_init_standard_replaced(module_dir: Path, monkeypatch: pytest.MonkeyPatch)` — pytest discovery. Branches: 360.
- L367 `test_module_without_a_log_dir_gets_a_stderr_sink_instead_of_recursing(monkeypatch: pytest.MonkeyPatch, tmp_path: Path)` — pytest discovery.
- L384 `test_parse_hostport_handles_ipv4_ipv6_and_rejects_garbage()` — pytest discovery. Branches: 387.
- L392 `test_cli_defaults_match_the_documented_contract()` — pytest discovery.
- L402 `test_udp_and_tcp_listeners_block_locally_and_forward_with_a_proxyv2_header(booted: Booted)` — pytest discovery. Branches: 409, 422.
  - L405 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 409.
- L433 `test_tcp_client_connection_reuses_one_upstream_connection_and_header(booted: Booted)` — pytest discovery. Branches: 438, 441.
  - L434 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 438, 441.
- L456 `test_udp_query_unanswered_by_unbound_gets_servfail(booted: Booted)` — pytest discovery. Branches: 461.
  - L457 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 461.
- L470 `test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down(module_dir: Path, monkeypatch: pytest.MonkeyPatch)` — pytest discovery. Branches: 494.
  - L479 `boot_without_log_files(directory: str)` — test_upstream_observer@388, test_privilege_drop@84, test_no_module@245, test_listen_errors@62, test_frontend_e2e@485, test_dot@235.
  - L490 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 494.

#### tests/dns_proxy/test_dot.py

- L38 `CRT` — test_dot@50,61,76,81,85,86,87,88,91,104,108,110,137,174,195.
- L39 `KEY` — test_dot@50,61,76,85,87,91,102,103,106,110,137,174,177,195.
- L40 `CA1` — test_dot@77,81,85,86.
- L41 `CA2` — test_dot@78,81.
- L42 `VIP4` — test_safesearch@193, test_no_module@279, test_integration_unbound@265,309,375,473, test_frontend_e2e@75,182,423,502, test_dot@258.
- L43 `ZONE` — test_safesearch@122,137,147,158,176,183,186,192,201,214,220,244,258,268, test_no_module@77,106,114,115,127,140,160,170,177,204,254, test_hostile@80,153,281, test_frontend_e2e@66,80,87,97,105,120,140,144,170,177,181,189,210,216,220,221,260,271,282,298,308,403,424,435,458, test_dot@238,260, test_connection_limits@195,228,322.
- L44 `OTHER` — test_dot@50,224.
- L47 `_write_config(tmp_path: Path, *, entries: str | None=None, **kwargs: Any)` — test_dot@60,71,80,86,88,120,131,132,223,307. Branches: 49.
- L59 `test_enabled_resolver_gives_its_port_certificate_and_key(tmp_path: Path)` — pytest discovery.
- L68 `test_tls_port_is_pfsenses_tlsport_and_falls_back_to_853_when_it_is_not_a_port(tmp_path: Path, tlsport: object, expected: int)` — pytest discovery.
- L74 `test_the_ca_chain_follows_the_certificate_as_unbound_is_given_it(tmp_path: Path)` — pytest discovery.
- L84 `test_a_ca_chain_that_loops_or_breaks_ends_instead_of_hanging(tmp_path: Path)` — pytest discovery.
- L91 `GOOD` — test_dot@119.
- L116 `test_a_resolver_that_cannot_serve_dot_is_a_clear_error(tmp_path: Path, kwargs: dict[str, Any], message: str)` — pytest discovery.
- L126 `test_the_resolvers_own_dot_switch_does_not_decide_whether_dot_is_served(tmp_path: Path)` — pytest discovery.
- L140 `test_a_missing_or_malformed_config_is_a_clear_error(tmp_path: Path)` — pytest discovery.
- L152 `test_the_context_is_loaded_from_private_files_that_do_not_outlive_it(certificate: tuple[bytes, bytes], monkeypatch: pytest.MonkeyPatch)` — pytest discovery.
  - L159 `spy(self: ssl.SSLContext, certfile: Any, keyfile: Any=None, password: Any=None)` — test_privilege_drop@82,83, test_hostile@314, test_frontend_e2e@119, test_dot@165,206.
- L173 `test_a_certificate_that_does_not_load_is_a_clear_error(certificate: tuple[bytes, bytes])` — pytest discovery.
- L183 `test_the_temporary_key_files_are_gone_after_a_failed_load(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, key_kind: str)` — pytest discovery. Branches: 189, 204.
  - L199 `refuse()` — test_privilege_drop@151, test_dot@204.
  - L202 `spy(self: ssl.SSLContext, certfile: Any, keyfile: Any=None, password: Any=None)` — test_privilege_drop@82,83, test_hostile@314, test_frontend_e2e@119, test_dot@165,206. Branches: 204.
- L216 `test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address(module_dir: Path, tmp_path: Path, certificate: tuple[bytes, bytes], monkeypatch: pytest.MonkeyPatch)` — pytest discovery. Branches: 246.
  - L230 `boot_without_log_files(directory: str)` — test_upstream_observer@388, test_privilege_drop@84, test_no_module@245, test_listen_errors@62, test_frontend_e2e@485, test_dot@235.
  - L237 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 246.
- L268 `test_tls_1_2_and_1_3_clients_are_both_served(booted: Any, tmp_path: Path, certificate: tuple[bytes, bytes], max_version: Any, negotiated: str)` — pytest discovery. Branches: 280.
  - L275 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 280.
- L293 `test_cli_dot_options_default_to_off_and_pfsenses_config_path()` — pytest discovery.
- L300 `test_an_encrypted_private_key_is_refused_without_prompting_and_plain_dns_keeps_serving(module_dir: Path, tmp_path: Path)` — pytest discovery. Branches: 320, 324, 326, 329, 339.

#### tests/dns_proxy/test_dnswire.py

- L11 `WWW` — test_dnswire@46,50,91,96,174,232,239.
- L12 `IN` — test_dnswire@20,52,68,76,135,232,239.
- L15 `_hdr(qd: int=0, an: int=0, ns: int=0, ar: int=0, *, flags: int=33152, qid: int=43981)` — test_hostile@51,62,67,103,120, test_dnswire@46,50,81,91,96,103,105,169,174,179,186,192,204,206,217,223,232,239.
- L19 `_rr(owner: bytes, rtype: int, rdata: bytes, ttl: int=60)` — test_dnswire@78,79,80,91.
- L23 `_response()` — test_dnswire@57,161,164.
- L44 `test_encode_query_matches_hand_built_bytes()` — pytest discovery.
- L49 `test_parse_hand_built_query()` — pytest discovery.
- L56 `test_response_round_trips_and_compresses_owner_names()` — pytest discovery.
- L75 `test_parse_expands_compression_pointers_inside_rdata()` — pytest discovery.
- L89 `test_parse_keeps_rdata_of_types_that_may_not_be_compressed()` — pytest discovery.
- L95 `test_parse_ignores_bytes_after_the_last_record()` — pytest discovery.
- L100 `test_names_round_trip_escaped_labels()` — pytest discovery.
- L109 `test_opt_record_marks_edns_and_carries_the_do_bit()` — pytest discovery.
- L133 `test_rr_from_text_builds_the_wire_rdata(text: str, rtype: int, rdata: bytes)` — pytest discovery.
- L153 `test_rr_from_text_rejects_what_it_cannot_encode(text: str)` — pytest discovery.
- L162 `test_every_truncation_of_a_valid_response_is_rejected(cut: int)` — pytest discovery.
- L167 `test_pointer_to_itself_is_rejected()` — pytest discovery.
- L172 `test_forward_pointer_is_rejected()` — pytest discovery.
- L177 `test_two_pointers_aimed_at_each_other_are_rejected()` — pytest discovery.
- L184 `test_truncated_pointer_is_rejected()` — pytest discovery.
- L190 `test_label_longer_than_63_or_reserved_type_is_rejected(length_octet: int)` — pytest discovery.
- L197 `test_encoding_a_label_longer_than_63_is_rejected()` — pytest discovery.
- L202 `test_name_of_255_octets_is_accepted_and_256_is_not()` — pytest discovery.
- L211 `test_empty_label_in_the_middle_of_a_name_is_rejected()` — pytest discovery.
- L216 `test_question_count_zero_parses_to_no_questions()` — pytest discovery.
- L221 `test_header_counts_larger_than_the_packet_are_rejected_before_parsing()` — pytest discovery.
- L226 `test_header_shorter_than_twelve_bytes_is_rejected()` — pytest discovery.
- L231 `test_rdlength_beyond_the_packet_is_rejected()` — pytest discovery.
- L237 `test_name_inside_rdata_that_runs_past_rdlength_is_rejected()` — pytest discovery.

#### tests/dns_proxy/test_connection_limits.py

- L29 `ZONE` — test_safesearch@122,137,147,158,176,183,186,192,201,214,220,244,258,268, test_no_module@77,106,114,115,127,140,160,170,177,204,254, test_hostile@80,153,281, test_frontend_e2e@66,80,87,97,105,120,140,144,170,177,181,189,210,216,220,221,260,271,282,298,308,403,424,435,458, test_dot@238,260, test_connection_limits@195,228,322.
- L30 `Connection` — test_connection_limits@60,87,108.
- L33 `WatchedFrontend()` — test_connection_limits@116,150,196,229,256,323,340,366,393.
  - L36 `__init__(self, *args: Any, **kwargs: Any)` — test_connection_limits@37, frontend_constants@61, pfb_unbound@3422. Fields: finished.
  - L40 `_tcp_client(self, *args: Any, **kwargs: Any)` — test_connection_limits@42,306, frontend_helpers@192, pfb_dns_proxy@477. Branches: 41.
- L48 `Listener()` — test_connection_limits@66,70,74,79,108,124,150,189,222,251,317,338,361, frontend_helpers@45,47, pfb_dns_proxy@204,227,230,233,471,726,727.
  - L49 `tls` — test_connection_limits@54,61,70,159,163.
  - L50 `trust` — test_no_module@155,164, test_integration_unbound@358,368,369,417,427, test_dot@221,248,250,273,281, test_connection_limits@62,69,70,390,400, dot_helpers@99,119.
  - L51 `context` — test_no_module@162, test_dot@169,170, test_connection_limits@55,395, frontend_helpers@67, dot_helpers@101,103,121, pfsense_dot@101,111,114, pfb_dns_proxy@477,535,536.
  - L53 `start(self, frontend: pfb_dns_proxy.Frontend)` — test_privilege_drop@216, test_integration_unbound@114, test_dot@319, test_connection_limits@197,230,257,324,341,367, frontend_helpers@144,159,332, dnswire@245,247, pfb_unbound@320,330,331,335,336,2226,2237,2252,2268,2282,3462,3686,5339,5343. Branches: 54.
  - L60 `connect(self, server: tuple[str, int])` — test_connection_limits@110,127,157,258,263,372, pfb_unbound@2942. Branches: 61.
- L66 `_listener(tls: bool, directory: Path, certificate: tuple[bytes, bytes])` — test_connection_limits@75,80.
- L74 `listener(request: pytest.FixtureRequest, tmp_path: Path, certificate: tuple[bytes, bytes])` — test_upstream_observer@127, test_connection_limits@110,127,157,159,163,197,198,200,205,230,233,234,235,257,258,260,263, frontend_helpers@53, pfb_dns_proxy@480,481,482,484,739.
- L79 `dot_listener(tmp_path: Path, certificate: tuple[bytes, bytes])` — test_connection_limits@324,325,327,341,345,367,372.
- L83 `_framed(wire: bytes)` — test_no_module@183, test_connection_limits@89,164.
- L87 `_ask(connection: Connection, qid: int, name: str=ALLOWED)` — test_connection_limits@111,202,263,372.
- L95 `_until_closed(reader: asyncio.StreamReader)` — test_connection_limits@145,165,261,370,399. Branches: 98, 99, 101, 103.
- L108 `_served(listener: Listener, server: tuple[str, int], qid: int)` — test_connection_limits@198,205,233,325.
- L116 `_slot_freed(frontend: WatchedFrontend)` — test_connection_limits@168,371. Branches: 118, 120.
- L124 `_handshake_outcome(listener: Listener, server: tuple[str, int])` — test_connection_limits@327,345. Branches: 126, 128.
- L134 `_hello_answer(server: tuple[str, int])` — test_connection_limits@328. Branches: 138, 140, 143.
- L150 `_turned_away(listener: Listener, server: tuple[str, int], frontend: WatchedFrontend)` — test_connection_limits@200,234,235,260. Branches: 156, 158, 162.
- L172 `TRACEBACK_HEADER` — test_connection_limits@177,178,428.
- L175 `_tracebacks_logged(caplog: pytest.LogCaptureFixture, stderr: str)` — test_connection_limits@409,438,447.
- L181 `_overload_lines(warnings: list[object])` — test_connection_limits@217,218,236.
- L188 `test_connections_beyond_the_cap_are_closed_unread_and_the_others_keep_working(booted: Booted, listener: Listener, monkeypatch: pytest.MonkeyPatch)` — pytest discovery. Branches: 199, 209.
  - L194 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 199, 209.
- L221 `test_a_new_overload_after_the_clients_drained_is_logged_again(booted: Booted, listener: Listener, monkeypatch: pytest.MonkeyPatch)` — pytest discovery. Branches: 232.
  - L227 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 232.
- L245 `test_the_default_idle_timeout_is_30_seconds()` — pytest discovery.
- L250 `test_a_client_that_sends_nothing_holds_its_slot_only_until_the_idle_timeout(booted: Booted, listener: Listener, monkeypatch: pytest.MonkeyPatch)` — pytest discovery. Branches: 259.
  - L255 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 259.
- L274 `test_the_tcp_cap_does_not_limit_udp(booted: Booted)` — pytest discovery. Branches: 278.
  - L275 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 278.
- L287 `_ResetBeforeTheHandlerRan()` — test_connection_limits@302.
  - L290 `__init__(self)` — test_connection_limits@37, frontend_constants@61, pfb_unbound@3422. Fields: closed.
  - L293 `get_extra_info(self, name: str, default: object=None)` — test_hostile@214,363, frontend_helpers@255,270, dot_helpers@110, pfb_dns_proxy@526,578.
  - L296 `close(self)` — test_upstream_observer@69, test_unbound_clause_shape@105, test_privilege_drop@243, test_no_module@192,194,217, test_integration_unbound@194,202,203, test_hostile@170,232,276,293,369, test_frontend_e2e@446, test_connection_limits@130,147,167,203,206,210,237,266,332,347,375,403, frontend_helpers@53,170,200,201,217,257,272,292,317,352, dot_helpers@112, pfb_upstream_observer@62, pfb_dns_proxy@197,222,454,489,491,493,497,513,528,550,551,629,656,663,739, pfb_unbound@959,984,1016,1034,1040,1183,1203,1290,1310,2970,3964. Fields: closed.
- L300 `test_a_connection_that_is_gone_before_its_handler_runs_does_not_keep_a_slot(booted: Booted)` — pytest discovery. Branches: 305.
  - L304 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 305.
- L316 `test_a_dot_client_over_the_cap_is_refused_during_its_handshake_and_sent_no_handshake_bytes(booted: Booted, dot_listener: Listener, monkeypatch: pytest.MonkeyPatch)` — pytest discovery. Branches: 326, 331.
  - L321 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 326, 331.
- L338 `test_a_dot_client_still_in_its_handshake_holds_a_slot(booted: Booted, dot_listener: Listener)` — pytest discovery. Branches: 344.
  - L339 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 344.
- L356 `test_the_default_handshake_deadline_is_10_seconds()` — pytest discovery.
- L360 `test_a_dot_client_that_never_sends_a_hello_is_disconnected_at_the_handshake_timeout_and_its_slot_is_freed(booted: Booted, dot_listener: Listener, monkeypatch: pytest.MonkeyPatch)` — pytest discovery. Branches: 369.
  - L365 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 369.
- L381 `test_a_non_tls_client_is_dropped_without_a_traceback_and_the_next_client_is_served(booted: Booted, certificate: tuple[bytes, bytes], tmp_path: Path, caplog: pytest.LogCaptureFixture, capfd: pytest.CaptureFixture[str])` — pytest discovery. Branches: 397.
  - L392 `scenario()` — test_upstream_observer@323,339,358,369,412, test_safesearch@281, test_privilege_drop@105, test_no_module@139,169,197,220,273, test_listen_errors@86, test_integration_unbound@239,264,282,297,308,323,348,469,582,607,633,667, test_hostile@83,173,202,237,298,371, test_frontend_e2e@421,451,466,501, test_dot@256,286, test_connection_limits@213,242,269,283,308,335,350,378,406. Branches: 397.
- L415 `_a_real_traceback()` — test_connection_limits@427. Branches: 416, 418.
- L423 `test_the_traceback_predicate_flags_a_log_that_has_one(channel: str, caplog: pytest.LogCaptureFixture, capfd: pytest.CaptureFixture[str])` — pytest discovery. Branches: 429, 431, 432, 434.
- L441 `test_the_traceback_predicate_passes_a_log_without_one(caplog: pytest.LogCaptureFixture, capfd: pytest.CaptureFixture[str])` — pytest discovery.

#### tests/dns_proxy/hang_guard.py

- L19 `hang_guard()` — implicit, literal lookup, or no static reader. Branches: 27.
  - L22 `on_alarm(_signum: int, _frame: FrameType | None)` — hang_guard@25.

#### tests/dns_proxy/frontend_helpers.py

- L26 `WATCHDOG` — test_upstream_observer@89,184,402,410, test_safesearch@101,270, test_privilege_drop@100,103,215,229,236, test_no_module@54,128,161,178,184,187,205,214,261,271, test_listen_errors@74,84, test_integration_unbound@130,234,365,395,424, test_hostile@78,194,222,230,231,282,290,291, test_frontend_e2e@50,407,436,444,445,495,499, test_dot@247,254,276,318,331,336, test_connection_limits@63,91,92,99,119,142,196,229,256,276,301,323,340,343,366,368,393,396, frontend_helpers@255,264,268,269,289,301,313,331,345, dot_helpers@103,108,109,121.
- L27 `PROXY_FIXED` — test_hostile@267, frontend_helpers@176,206.
- L30 `build_query(name: str, qtype: int=dnswire.TYPE_A, *, qid: int=4660, rd: bool=True, edns: bool=False, do: bool=False)` — test_upstream_observer@431, test_safesearch@123,137,148,159,177,184,192,202,214,220,245,259,273,276, test_privilege_drop@230,263, test_no_module@47,48,49,99,115,124,157,183,212,213,292,305,315, test_listen_errors@80, test_integration_unbound@260,261,278,279,293,294,306,321,346,368,369,398,399,427,443,467,578,579,602,603,604,626,628,629,665, test_hostile@164,198,228,288,366, test_frontend_e2e@67,80,88,96,105,121,129,141,166,170,178,188,221,231,243,252,261,271,282,298,308,329,411,412,414,415,424,442,462,496, test_dot@248,250,260,281, test_connection_limits@89,164,279,400. Branches: 40, 41.
- L45 `_bind_strict(listen: Sequence[str], port: int, *, udp: bool)` — frontend_helpers@60,67. Branches: 48, 49, 51, 52.
- L58 `serve_plain(frontend: pfb_dns_proxy.Frontend, listen: Sequence[str], port: int)` — test_safesearch@271, test_no_module@129,179,206, test_integration_unbound@235,396, test_hostile@157,195,223,283,364, test_frontend_e2e@408,437,460, test_connection_limits@57,277.
- L63 `serve_dot(frontend: pfb_dns_proxy.Frontend, listen: Sequence[str], port: int, context: ssl.SSLContext)` — test_no_module@162, test_integration_unbound@366,425, test_dot@277, test_connection_limits@55,395.
- L70 `EDNS_OPTION_EDE` — frontend_helpers@91.
- L71 `UPSTREAM_SOA` — frontend_helpers@95.
- L75 `UpstreamVerdict()` — test_integration_unbound@494,499,506,507,508,509,511,514,517,519,521,524,527,530,533,536,538,539,541,544,598,618,652,656, frontend_helpers@87,109.
  - L80 `rcode` — test_unbound_shim@129, test_safesearch@124,209,221,245,259, test_privilege_drop@266, test_no_module@101,109,317, test_integration_unbound@285,298,668, test_hostile@112,123,175,202,299,382,395, test_frontend_e2e@69,89,116,117,122,124,211,216,233,252,261,271,282,299,308,467, test_dot@287,333, test_dnswire@51, test_connection_limits@112,207,264,284,373, frontend_helpers@88, unbound_shim@353, pfb_dns_proxy@252,368,409,412,416,417, pfb_unbound@2582,3936.
  - L81 `ra` — frontend_helpers@89, pfb_unbound@3936.
  - L82 `aa` — frontend_helpers@89, pfb_unbound@3936.
  - L83 `ede` — frontend_helpers@91, pfb_unbound@2570,2573,3936.
  - L84 `answers` — test_upstream_observer@432, test_safesearch@106, test_privilege_drop@246, test_no_module@142,294,306, test_listen_errors@81,120,171,194, test_integration_unbound@247,299, test_hostile@98,124,299,325,383,395, test_frontend_e2e@55,81,89,100,122,299, test_dot@258, test_dnswire@53,62,68,69,70,82,92, test_connection_limits@284, frontend_helpers@95,96,97, unbound_shim@256, pfb_dns_proxy@401,402, dnswire@280,306,330.
- L87 `_upstream_reply(query: dnswire.Message, verdict: UpstreamVerdict)` — frontend_helpers@118. Branches: 89, 89, 94, 95.
- L100 `FakeUnbound()` — test_safesearch@64,109,122,137,147,158,176,183,186,192,214,220,244,258,268, test_privilege_drop@90, test_no_module@77,106,114,115,127,140,160,170,177,204,254, test_integration_unbound@182, test_hostile@80,153,281, test_frontend_e2e@66,80,87,97,105,120,140,144,170,177,181,189,210,216,220,221,260,271,282,298,308,403,424,435,458, test_dot@238,260, test_connection_limits@195,228,322, frontend_helpers@135,182.
  - L107 `__init__(self, zone: dict[tuple[str, int], list[str]])` — test_connection_limits@37, frontend_constants@61, pfb_unbound@3422. Fields: queries, verdicts, zone.
  - L112 `answer(self, wire: bytes)` — test_unbound_shim@226,252,260,309,311, test_safesearch@68,78,186,238, test_no_module@115,140,170,294, test_hostile@270, test_frontend_e2e@144,181,189,221,424, test_dot@260, test_connection_limits@329, frontend_helpers@125,155,211,232, unbound_shim@242,243,279, pfb_dns_proxy@260,394,397, pfb_unbound@1256,1257,7301,7368,7453,7457,7501,7636,7640,7644. Branches: 117, 120.
  - L124 `__call__(self, wire: bytes)` — implicit, literal lookup, or no static reader.
- L128 `FakeAuthoritative()` — test_integration_unbound@157,182.
  - L135 `__init__(self, unbound: FakeUnbound, *, delay: float=0.0)` — test_connection_limits@37, frontend_constants@61, pfb_unbound@3422. Fields: _thread, _timers, _wake_read, _wake_write, delay, port, sock, unbound.
  - L146 `_serve(self)` — test_listen_errors@117,131,149,168,192, frontend_helpers@143. Branches: 150, 151, 152, 156.
  - L163 `close(self)` — test_upstream_observer@69, test_unbound_clause_shape@105, test_privilege_drop@243, test_no_module@192,194,217, test_integration_unbound@194,202,203, test_hostile@170,232,276,293,369, test_frontend_e2e@446, test_connection_limits@130,147,167,203,206,210,237,266,332,347,375,403, frontend_helpers@53,170,200,201,217,257,272,292,317,352, dot_helpers@112, pfb_upstream_observer@62, pfb_dns_proxy@197,222,454,489,491,493,497,513,528,550,551,629,656,663,739, pfb_unbound@959,984,1016,1034,1040,1183,1203,1290,1310,2970,3964. Branches: 166, 169.
- L173 `split_proxy_header(data: bytes)` — test_hostile@345, frontend_helpers@229.
- L179 `FakeProxyUpstream()` — test_safesearch@269, test_privilege_drop@90, test_no_module@127,160,177,204,254, test_hostile@153,262, test_frontend_e2e@406,435,458, test_dot@238, test_connection_limits@195,228,322, frontend_helpers@221.
  - L182 `__init__(self, unbound: FakeUnbound, *, silent: bool=False)` — test_connection_limits@37, frontend_constants@61, pfb_unbound@3422. Fields: _tcp, _udp, headers, port, silent, unbound.
  - L190 `__aenter__(self)` — implicit, literal lookup, or no static reader. Fields: _tcp, _udp, port.
  - L198 `__aexit__(self, *_exc: object)` — implicit, literal lookup, or no static reader.
  - L204 `_tcp_client(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter)` — test_connection_limits@42,306, frontend_helpers@192, pfb_dns_proxy@477. Branches: 205, 209, 214.
- L220 `_UdpUpstream()` — frontend_helpers@194.
  - L221 `__init__(self, owner: FakeProxyUpstream)` — test_connection_limits@37, frontend_constants@61, pfb_unbound@3422. Fields: owner, transport.
  - L225 `connection_made(self, transport: asyncio.BaseTransport)` — implicit, literal lookup, or no static reader. Fields: transport.
  - L228 `datagram_received(self, data: bytes, addr: tuple[str, int])` — implicit, literal lookup, or no static reader. Branches: 231.
- L235 `_OneReply()` — frontend_helpers@251,283.
  - L236 `__init__(self, result: asyncio.Future[bytes])` — test_connection_limits@37, frontend_constants@61, pfb_unbound@3422. Fields: result.
  - L239 `datagram_received(self, data: bytes, addr: tuple[str, int])` — implicit, literal lookup, or no static reader. Branches: 240.
- L244 `udp_exchange(server: tuple[str, int], wire: bytes, *, source: str='127.0.0.1')` — test_upstream_observer@431, test_safesearch@273, test_privilege_drop@263, test_no_module@132,267,315, test_listen_errors@80, test_integration_unbound@260,261,278,293,306,321,398,443,578,579,602,604,626,628,629,665, test_hostile@198,366, test_frontend_e2e@411,414,462,496, test_connection_limits@279. Branches: 253.
- L260 `tcp_exchange(server: tuple[str, int], wire: bytes, *, source: str='127.0.0.1')` — test_safesearch@276, test_no_module@133, test_integration_unbound@279,294,346,399,603, test_frontend_e2e@412,415. Branches: 265.
- L275 `udp_concurrent(server: tuple[str, int], queries: list[tuple[str, bytes]])` — test_integration_unbound@459. Branches: 286, 287, 291.
- L295 `tcp_concurrent(server: tuple[str, int], queries: list[tuple[str, bytes]])` — test_integration_unbound@459. Branches: 309, 310, 316.
  - L305 `read_reply(reader: asyncio.StreamReader)` — frontend_helpers@313.
- L321 `running_proxy(argv: Sequence[str], *, interpreter: str=sys.executable, cwd: Path | None=None)` — test_privilege_drop@262, test_no_module@314, test_integration_unbound@442. Branches: 333, 337, 339, 348, 351.

#### tests/dns_proxy/frontend_constants.py

- L11 `REPO_ROOT` — test_unbound_shim@21, frontend_constants@12.
- L12 `SHIPPED_DIR` — test_unbound_shim@20, test_privilege_drop@185, frontend_constants@13, conftest@24.
- L13 `PROTO_DIR` — test_upstream_observer@32, test_privilege_drop@133,212, test_listen_errors@219, test_integration_unbound@187, test_dot@308, frontend_helpers@329, conftest@17.
- L15 `DNSBL_IPV4` — test_safesearch@35, test_no_module@38, test_listen_errors@34, test_integration_unbound@53, test_frontend_e2e@35, test_dot@42, frontend_constants@28.
- L16 `DNSBL_IPV6` — test_frontend_e2e@82, frontend_constants@29.
- L17 `BLOCKED` — test_privilege_drop@188,230,263, test_no_module@41,47,124,157,292,305,315, test_listen_errors@80, test_integration_unbound@61,260,265,368,375,398,399,406,407,408,409,427,431,432,433,443,444,445,463,475,476, test_hostile@120,228, test_frontend_e2e@67,75,80,88,90,105,411,412,423,496,502, test_dot@248,258,281, test_connection_limits@263,279,372,400.
- L18 `ALLOWED` — test_no_module@42,99,115,183,212,213, test_integration_unbound@59,261,266,267,278,279,286,287,288,293,294,369,376,377,379, test_hostile@37,164,198,288,352,366, test_frontend_e2e@37,141,145,166,170,221,231,243,252,261,271,282,298,308,329,414,415,424,442,462, test_dot@43,250,260, test_connection_limits@29,87,164.
- L21 `INI` — test_privilege_drop@192, conftest@33.
- L38 `SAFESEARCH_CSV` — conftest@56.
- L49 `BYPASSED_CLIENT` — test_integration_unbound@460,474, frontend_constants@53.
- L50 `FILTERED_CLIENT` — test_integration_unbound@460,473,481.
- L51 `GP_BYPASS_INI` — conftest@69.
- L57 `LogFeed()` — frontend_constants@80, conftest@45.
  - L60 `__init__(self)` — test_connection_limits@37, frontend_constants@61, pfb_unbound@3422. Fields: _cond.
  - L64 `append(self, item: tuple[str, str])` — test_upstream_observer@138, test_unbound_shim@226,241,252,260,309, test_safesearch@76,89,93,238, test_privilege_drop@64,70,75,222, test_no_module@67,85,238, test_integration_unbound@120,645, test_hostile@143,150,184,185,268,291,311, test_frontend_e2e@116,196,318,445,481, test_dot@162,203,325, test_connection_limits@192,225,236, frontend_helpers@50,113,158,208,230,338, frontend_constants@66, conftest@46, unbound_shim@208,213,214,221,226, pfsense_dot@57,109, pfb_dns_proxy@214,218,236,287,480,483,484, dnswire@135,137,139,166,175,181,235,279,289,323,325, pfb_unbound@202,235,237,239,255,308,663,762,1119,1123,1128,1340,1463,1520,2604,2856,3459,4411,5051,5078,5080,5101,5122,5280,5320,5325,5650,6168,6658,6707,6801,6804,6806,6998,7301,7368,7420,7453,7457,7501,7533,7553,7636,7640,7645.
  - L69 `wait_for(self, done: Callable[[list[tuple[str, str]]], bool], timeout: float=10.0)` — test_upstream_observer@305,410, test_unbound_clause_shape@101, test_privilege_drop@100,103, test_no_module@184,187,214,271, test_listen_errors@84, test_integration_unbound@130,198,267,287,310,328,350,377,407,432,445,479,565, test_hostile@230,231,290,291, test_frontend_e2e@444,445,495,499, test_dot@247,254, test_connection_limits@63,91,92,99,119,142,343,368,396, frontend_helpers@255,264,268,269,289,301,313, frontend_constants@72, dot_helpers@102,108,109,120, pfb_dns_proxy@539,540,546,625,647,653,654. Branches: 72.
- L78 `Booted()` — test_upstream_observer@183,187,192,209,216,222,270,287,294,303,309,327,343,361, test_safesearch@82,100,120,136,145,157,174,182,190,200,213,218,231,251,266, test_no_module@75, test_integration_unbound@231,250,255,273,291,302,316,341,354,454,556,562,571,594,614,656, test_hostile@76,107,118,130,147,180,209,279,306,356,375,388, test_frontend_e2e@49,58,65,79,86,95,104,111,127,139,149,169,176,187,192,208,214,219,227,236,248,255,265,275,286,302,312,402,433,456, test_connection_limits@189,222,251,274,300,317,338,361,382, conftest@38,48,60,73,86.
  - L79 `module` — test_upstream_observer@58,64,65,66,67,97,106,130,138,139,160,166,184,316,383,384, test_unbound_shim@29,38,39,333,334,335,343, test_safesearch@101,243,257,270, test_privilege_drop@77,78, test_no_module@54,78,240,241, test_listen_errors@57,58, test_integration_unbound@234,365, test_hostile@78,155,194,222,282,308,314,363, test_frontend_e2e@50,259,270,281,288,297,307,363,407,436,459,481,482,483, test_dot@232,233,276, test_connection_limits@196,229,256,276,301,323,340,366,393, conftest@46,48,50, unbound_shim@455,456,460,475,478, pfb_dns_proxy@121,127,132,306,322,323,324,347,741,745,761,762.
  - L80 `log` — test_upstream_observer@188,305, test_no_module@80,90, test_integration_unbound@251,565, test_frontend_e2e@59,202, conftest@46,48, pfb_unbound@1595,3401,3473,3477,4579,4618,4648,4670,5075,5131,5720.

#### tests/dns_proxy/dot_helpers.py

- L20 `REFID` — test_privilege_drop@58, test_listen_errors@96, test_dot@50,76,85,87,91,101,102,103,104,106,108,110,224,307, dot_helpers@73.
- L23 `free_port()` — test_privilege_drop@59,213,260, test_no_module@311, test_dot@222.
- L29 `make_certificate(directory: Path, name: str='server', *, passphrase: str | None=None)` — test_integration_unbound@356,415, test_dot@192,305, conftest@96. Branches: 34, 37.
- L49 `b64(data: bytes)` — test_privilege_drop@58, test_listen_errors@96, test_integration_unbound@360,419, test_dot@44,50,76,77,78,85,87,91,102,103,104,106,108,110,224,307.
- L53 `cert_element(refid: str, crt: str | None, prv: str | None, caref: str | None=None)` — test_privilege_drop@58, test_listen_errors@96, test_integration_unbound@360,419, test_dot@44,50,76,85,87,91,102,103,104,106,108,110,224,307. Branches: 56, 57, 58.
- L62 `ca_element(refid: str, crt: str, caref: str | None=None)` — test_dot@77,78,85,110. Branches: 65.
- L70 `config_xml(*, enablessl: bool=True, certref: str | None=REFID, tlsport: object | None=853, entries: str='', unbound: bool=True)` — test_privilege_drop@59, test_listen_errors@96,189, test_integration_unbound@360,419, test_dot@52. Branches: 80, 81, 82, 83.
- L87 `dot_exchange(server: tuple[str, int], wire: bytes, trust: Path, *, source: str='127.0.0.1', max_version: ssl.TLSVersion | None=None)` — test_no_module@164, test_integration_unbound@368,369,427, test_dot@248,250,281, test_connection_limits@400. Branches: 100, 105.
- L115 `open_dot(server: tuple[str, int], trust: Path, *, source: str='127.0.0.1')` — test_connection_limits@62.

#### tests/dns_proxy/conftest.py

- L21 `module_dir(tmp_path: Path)` — test_upstream_observer@386,394,419,421,422,428,434,436, test_privilege_drop@80,93,213,233,234,244, test_no_module@243,292,293,304,305, test_listen_errors@60,115,129,147,166,190, test_frontend_e2e@356,359,394,473,487, test_dot@226,241,309, conftest@41,44,56,68,81, unbound_shim@442,444,448,449,451,453,479,480, pfb_dns_proxy@119,736. Branches: 23.
- L38 `booted(module_dir: Path, monkeypatch: pytest.MonkeyPatch)` — test_upstream_observer@184,188,218,219,305,306, test_safesearch@101, test_no_module@78,80,90, test_integration_unbound@234,251,264,269,282,297,308,311,365,380,558,565, test_hostile@78,109,121,132,155,194,222,282,308,314,316,363,381,394, test_frontend_e2e@50,59,68,80,88,97,105,106,121,129,142,146,166,170,171,179,183,189,200,202,210,216,222,223,232,243,244,252,259,261,270,271,281,282,288,297,298,307,308,329,407,436,459, test_dot@276, test_connection_limits@196,229,256,276,301,323,340,366,393, conftest@62,75,88. Branches: 47.
- L54 `safesearch_csv(module_dir: Path)` — implicit, literal lookup, or no static reader.
- L60 `ss_booted(safesearch_csv: None, booted: Booted)` — test_safesearch@123,137,149,159,177,185,192,202,214,220,243,245,257,259,270, test_integration_unbound@323,348.
- L66 `bypass_list(module_dir: Path)` — implicit, literal lookup, or no static reader.
- L73 `gp_booted(bypass_list: None, booted: Booted)` — test_integration_unbound@469,481.
- L79 `forwarding_ini(module_dir: Path)` — implicit, literal lookup, or no static reader.
- L86 `fwd_booted(forwarding_ini: None, booted: Booted)` — test_upstream_observer@193,194,210,213,223,224,272,274,276,289,290,296,313,319,331,349,354,366, test_integration_unbound@580,582,584,605,607,609,610,630,633,635,667.
- L92 `certificate(tmp_path_factory: pytest.TempPathFactory)` — test_privilege_drop@56, test_no_module@153, test_listen_errors@94,146,165, test_dot@166,177,219,271,278, test_connection_limits@67,75,80,390,394.

#### src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py

- L27 `MODULE_ID` — test_upstream_observer@97,106,130,139,160,161,316, pfb_dns_proxy@121,132,324,325.
- L29 `RR_TYPE_A` — test_upstream_observer@74,176, test_unbound_shim@49,225,240,251,259,308, pfb_unbound@1801,7295,7298,7338,7418,7449,7452,7635.
- L30 `RR_TYPE_NS` — pfb_unbound@1808.
- L31 `RR_TYPE_CNAME` — pfb_unbound@1804.
- L32 `RR_TYPE_PTR` — pfb_unbound@1809.
- L33 `RR_TYPE_MX` — pfb_unbound@1807.
- L34 `RR_TYPE_TXT` — pfb_unbound@1811,7481,7500.
- L35 `RR_TYPE_SIG` — pfb_unbound@1806.
- L36 `RR_TYPE_AAAA` — test_upstream_observer@109,116, test_unbound_shim@195, pfb_unbound@1802,7338,7411,7450,7455,7456,7639.
- L37 `RR_TYPE_SRV` — pfb_unbound@1810.
- L38 `RR_TYPE_DNAME` — pfb_unbound@1805.
- L39 `RR_TYPE_ANY` — pfb_unbound@1803,7635,7639.
- L40 `RR_CLASS_IN` — test_unbound_shim@225,240,251,259,308, test_safesearch@237, unbound_shim@169,189,261, pfb_unbound@7300,7367,7418,7452,7456,7500,7632.
- L43 `PKT_QR` — test_unbound_shim@225,240,251,259,308, test_safesearch@237, unbound_shim@50, pfb_unbound@7300,7367,7418,7452,7456,7500,7632.
- L44 `PKT_AA` — test_unbound_shim@259, unbound_shim@50.
- L45 `PKT_TC` — unbound_shim@50.
- L46 `PKT_RD` — unbound_shim@50, pfb_unbound@7367.
- L47 `PKT_CD` — unbound_shim@51.
- L48 `PKT_RA` — test_unbound_shim@225,308, unbound_shim@51, pfb_unbound@7300,7367,7418,7452,7456,7500,7632.
- L49 `PKT_AD` — unbound_shim@51.
- L50 `_PKT_WIRE` — unbound_shim@283.
- L53 `RCODE_NOERROR` — test_unbound_shim@212, unbound_shim@331, pfb_dns_proxy@368,409,416, pfb_unbound@7305,7344,7425,7467,7507,7655.
- L54 `RCODE_NXDOMAIN` — test_frontend_e2e@293, pfb_dns_proxy@368, pfb_unbound@2582,7438,7626.
- L57 `MODULE_EVENT_NEW` — test_upstream_observer@150, test_safesearch@234,254, pfb_upstream_observer@71, pfb_dns_proxy@358, pfb_unbound@7407,7672.
- L58 `MODULE_EVENT_PASS` — test_upstream_observer@151, pfb_upstream_observer@71, pfb_unbound@7407,7672.
- L59 `MODULE_EVENT_MODDONE` — test_upstream_observer@152, test_frontend_e2e@291, pfb_upstream_observer@73, pfb_dns_proxy@372,404, pfb_unbound@7676.
- L60 `MODULE_WAIT_MODULE` — test_upstream_observer@150,151, test_unbound_shim@215,216, test_safesearch@235,254, pfb_upstream_observer@72, pfb_dns_proxy@359, pfb_unbound@7673.
- L61 `MODULE_RESTART_NEXT` — test_safesearch@240,254, test_frontend_e2e@278, pfb_dns_proxy@375, pfb_unbound@7383.
- L62 `MODULE_WAIT_SUBQUERY` — implicit, literal lookup, or no static reader.
- L63 `MODULE_ERROR` — test_upstream_observer@153, test_frontend_e2e@267, pfb_upstream_observer@76, pfb_dns_proxy@363,379,396, pfb_unbound@7303,7370,7380,7422,7464,7504,7648,7701.
- L64 `MODULE_FINISHED` — test_upstream_observer@152, test_frontend_e2e@294,304, pfb_upstream_observer@74, pfb_dns_proxy@380, pfb_unbound@7308,7351,7360,7427,7439,7469,7509,7628,7669,7697.
- L66 `sec_status_unchecked` — test_unbound_shim@230, unbound_shim@158.
- L67 `sec_status_bogus` — implicit, literal lookup, or no static reader.
- L68 `sec_status_indeterminate` — implicit, literal lookup, or no static reader.
- L69 `sec_status_insecure` — pfb_unbound@7307,7347.
- L70 `sec_status_secure` — implicit, literal lookup, or no static reader.
- L72 `_MODULE_COUNT` — unbound_shim@310.
- L75 `callbacks` — test_upstream_observer@99, test_unbound_shim@44,46,97, test_frontend_e2e@113,119,324, unbound_shim@97,348,361,481.
- L78 `_log(level: str, msg: object)` — unbound_shim@84,88,92.
- L83 `log_info(msg: object)` — test_unbound_shim@75,336, pfb_dns_proxy@751, pfb_unbound@905,914,1169,1559,1563,1567,1571,1580,2176,2294,4029,7357,7377,7705.
- L87 `log_warn(msg: object)` — test_unbound_shim@76, test_connection_limits@446, pfb_upstream_observer@53,56,98, pfb_dns_proxy@238,350,362,429,510,570, pfb_unbound@1365.
- L91 `log_err(msg: object)` — test_unbound_shim@77, test_connection_limits@437, unbound_shim@355,367, pfb_dns_proxy@378,395,468,703,749, pfb_unbound@7700.
- L95 `_registrar(kind: str)` — unbound_shim@103,104,105,106,107.
  - L96 `register(callback: Callable[..., Any], env: Any, id: int)` — test_upstream_observer@64, frontend_helpers@148,149, unbound_shim@100.
- L103 `register_inplace_cb_reply` — test_unbound_shim@90,132,146, pfb_unbound@1558.
- L104 `register_inplace_cb_reply_cache` — test_unbound_shim@91, pfb_unbound@1562.
- L105 `register_inplace_cb_reply_local` — test_unbound_shim@92, pfb_unbound@1566.
- L106 `register_inplace_cb_reply_servfail` — test_unbound_shim@93, pfb_unbound@1570.
- L107 `register_inplace_cb_query_response` — test_unbound_shim@94,162,175, pfb_upstream_observer@55, pfb_unbound@1579.
- L110 `storeQueryInCache(qstate: Any, qinfo: Any, msgrep: Any, is_referral: int)` — test_unbound_shim@116, pfb_unbound@7354,7373.
- L114 `invalidateQueryInCache(qstate: Any, qinfo: Any)` — test_unbound_shim@116, pfb_unbound@7348,7372.
- L122 `RRSetKey()` — unbound_shim@141,219.
  - L123 `type_str` — test_unbound_shim@232,245,283, unbound_shim@185,219, pfb_dns_proxy@350,362, pfb_unbound@2738,2742,3533,3535,3540,3543,3554,7261,7281,7542.
- L127 `RRSetData()` — unbound_shim@136,219.
  - L128 `count` — test_upstream_observer@235, test_unbound_shim@233,302, test_integration_unbound@623, test_hostile@51,53,62,67,69, test_dnswire@59, unbound_shim@223,224, dnswire@281, pfb_unbound@320,3535,3538,4210,6142,6288,6303,6374,6408,6736,7263,7545.
  - L129 `rrsig_count` — test_unbound_shim@233,302,303.
  - L130 `rr_data` — test_unbound_shim@234,284,302, unbound_shim@213,223, pfb_unbound@3539,7264,7551.
  - L131 `rr_ttl` — unbound_shim@214,224.
- L135 `RRSetEntry()` — unbound_shim@142,219.
  - L136 `data` — test_upstream_observer@82, test_unbound_shim@188,233,234,284,301,302,303, test_no_module@67, test_integration_unbound@642,643,645,646, test_hostile@143,345, frontend_helpers@155,175,176,229,241, dot_helpers@50, unbound_shim@213,214,215,222,223,224,225, pfb_upstream_observer@89, pfb_dns_proxy@271,425,573,582,596,605,606, dnswire@210,212,216,218,230,235,245,250,257,266,268,269,274,275,277,282,283,285,287,290, pfb_unbound@711,713,2062,2063,2067,3531,3534,3898,7263,7264,7545,7551.
- L140 `RRSet()` — unbound_shim@145,204,219.
  - L141 `rk` — test_unbound_shim@232,245,283, pfb_unbound@2736,2738,2741,2742,3531,3532,7261,7281,7542.
  - L142 `entry` — test_unbound_shim@233,234,284,301,303, unbound_shim@213,214,215,222, pfsense_dot@40,41,78, pfb_unbound@713,757,758,759,781,783,3531,3534,5601,5603,5653,5655,5661,6296,6297,6318,6319,6320,6327,6328,6337,6338,6341,6367,6368,6371,6372,6377,6378,6573,6574,6577,6612,6613,6615,6619,6620,6622,6728,6729,6732,6733,6739,6740,7053,7054,7240,7242,7263,7264,7545,7551.
- L145 `RRSets()` — unbound_shim@155,196,199.
  - L148 `__getitem__(self, index: Any)` — unbound_shim@150,151. Branches: 149, 150.
- L154 `reply_info()` — unbound_shim@244,346, pfb_unbound@2729,2746,3484,3838,3852,3866,3880.
  - L155 `__init__(self, flags: int, rrsets: RRSets, counts: tuple[int, int, int], ttl: int)` — test_connection_limits@37, frontend_constants@61, pfb_unbound@3422. Fields: an_numrrsets, ar_numrrsets, authoritative, flags, ns_numrrsets, rrsets, security, ttl.
  - L164 `rrset_count(self)` — test_unbound_shim@244.
- L168 `query_info()` — test_upstream_observer@81,83, test_unbound_shim@50,195,200, unbound_shim@235,254,284,327, pfb_dns_proxy@288,354, pfb_unbound@2676,2720,3179,3482,3836,3850,3864,3878.
  - L169 `__init__(self, qname_str: str, qtype: int, qclass: int=RR_CLASS_IN)` — test_connection_limits@37, frontend_constants@61, pfb_unbound@3422. Fields: qclass, qname_str, qtype.
  - L175 `qname(self)` — test_unbound_shim@198, test_frontend_e2e@153,155, pfb_dns_proxy@275,288, pfb_unbound@7300,7301,7367,7368,7377.
  - L179 `qname_list(self)` — test_unbound_shim@197, pfb_unbound@2758,2763.
  - L184 `qtype_str(self)` — test_unbound_shim@199,200, pfb_unbound@2722,2723,2724,2725,2739,2740.
  - L188 `qclass_str(self)` — test_unbound_shim@199. Branches: 189.
- L192 `_rr_data(rdata: bytes)` — unbound_shim@213,223.
- L196 `_build_rrsets(sections: Sequence[Sequence[dnswire.RR]])` — unbound_shim@243. Branches: 202, 205, 206, 210, 212, 218.
- L230 `DnsMsg()` — test_upstream_observer@78,83, test_unbound_shim@276,290,299, unbound_shim@248,284,330, pfb_dns_proxy@256,267,291,369,402.
  - L233 `__init__(self, qinfo: query_info, flags: int, answer: list[dnswire.RR], authority: list[dnswire.RR], additional: list[dnswire.RR])` — test_connection_limits@37, frontend_constants@61, pfb_unbound@3422. Fields: additional, answer, authority, qinfo, rep. Branches: 245.
  - L248 `from_message(cls, message: dnswire.Message, fallback: dnswire.Question | None=None)` — test_unbound_shim@276,290,299, pfb_dns_proxy@369. Branches: 251, 252.
- L259 `DNSMessage()` — test_unbound_shim@225,240,251,259,308, test_safesearch@237, pfb_unbound@7300,7367,7418,7452,7456,7500,7632.
  - L260 `__init__(self, rr_name: str, rr_type: int, rr_class: int=RR_CLASS_IN, query_flags: int=0, default_ttl: int=0)` — test_connection_limits@37, frontend_constants@61, pfb_unbound@3422. Fields: additional, answer, authority, default_ttl, query_flags, question, rr_class, rr_name, rr_type.
  - L273 `set_return_msg(self, qstate: Any)` — test_unbound_shim@227,242,253,261,310, test_safesearch@239, pfb_unbound@7302,7369,7421,7463,7503,7647. Branches: 275, 281.
- L292 `ReplyAddr()` — unbound_shim@299,335.
  - L293 `addr` — test_unbound_shim@136,206, test_hostile@346, test_frontend_e2e@116,124, frontend_helpers@232, pfb_upstream_observer@85, pfb_dns_proxy@573,578,584, pfb_unbound@1476,2696,2711,2712,3911,3912.
  - L294 `port` — test_unbound_shim@136, test_unbound_clause_shape@75,133, test_safesearch@270, test_privilege_drop@92,226,230,263, test_no_module@128,161,178,205,256,315, test_listen_errors@170, test_integration_unbound@81,82,159,185,199,234,365,366,395,424,425,440,443, test_hostile@155,282, test_frontend_e2e@394,396,407,436,459, test_dot@61,71,137,224,240,257,329,332, test_connection_limits@196,229,323, frontend_helpers@50,60,67,194,342,343, pfsense_dot@86, pfb_dns_proxy@181,183,213,225,236,729,733,750.
- L298 `MeshReply()` — unbound_shim@300,305,335.
  - L299 `query_reply` — test_unbound_shim@206, unbound_shim@353, pfb_upstream_observer@85, pfb_unbound@2695,2696.
  - L300 `next` — test_upstream_observer@188, test_unbound_shim@207, test_integration_unbound@251, test_frontend_e2e@59, pfsense_dot@78, pfb_dns_proxy@246, pfb_unbound@2617,2698,4282.
- L304 `MeshInfo()` — unbound_shim@335.
  - L305 `reply_list` — test_unbound_shim@205,206,207, unbound_shim@351,353, pfb_upstream_observer@83,85, pfb_unbound@2692,2693,2694,2695,2696,2698,3906.
- L308 `ExtState()` — unbound_shim@332.
  - L309 `__init__(self)` — test_connection_limits@37, frontend_constants@61, pfb_unbound@3422. Fields: _states.
  - L312 `__getitem__(self, module_id: int)` — unbound_shim@150,151.
  - L315 `__setitem__(self, module_id: int, state: int)` — implicit, literal lookup, or no static reader.
- L319 `module_env()` — test_upstream_observer@97,106,130,139,316, test_unbound_shim@88,132,146,162,175, pfb_dns_proxy@121, pfb_unbound@1526.
  - L322 `cfg` — pfb_unbound@6610,6616,6623,6648,6649,6767,6769,6771,6777,6778,6817,6819,6825,6826,6889,6890,6900,6911,6928,6936,6953,6954,6982,6988,6989,7011,7026,7027,7029,7042,7048,7065,7072,7073,7171,7583,7610.
  - L323 `worker` — implicit, literal lookup, or no static reader.
- L326 `module_qstate()` — test_upstream_observer@78,81, test_unbound_shim@50, unbound_shim@346,358, pfb_dns_proxy@267,289,321,353,384,406, pfb_unbound@1479,2662,2688,2720,2729,2755,3180,3483,3837,3851,3865,3879,4033,7246,7269,7286,7312,7387.
  - L327 `__init__(self, qinfo: query_info, client_ip: str, client_port: int=0, query_flags: int=0)` — test_connection_limits@37, frontend_constants@61, pfb_unbound@3422. Fields: edns_opts_back_in_iter, ext_state, mesh_info, no_cache_store, qinfo, query_flags, return_msg, return_rcode.
- L339 `EdnsOpt()` — test_upstream_observer@82, test_unbound_shim@187, pfb_dns_proxy@287.
  - L342 `code` — test_upstream_observer@82, test_unbound_shim@188, test_integration_unbound@644, frontend_helpers@91, pfb_upstream_observer@89, dnswire@380, pfb_unbound@3898.
  - L343 `data` — test_upstream_observer@82, test_unbound_shim@188,233,234,284,301,302,303, test_no_module@67, test_integration_unbound@642,643,645,646, test_hostile@143,345, frontend_helpers@155,175,176,229,241, dot_helpers@50, unbound_shim@213,214,215,222,223,224,225, pfb_upstream_observer@89, pfb_dns_proxy@271,425,573,582,596,605,606, dnswire@210,212,216,218,230,235,245,250,257,266,268,269,274,275,277,282,283,285,287,290, pfb_unbound@711,713,2062,2063,2067,3531,3534,3898,7263,7264,7545,7551.
- L346 `fire_reply_callback(kind: str, qstate: module_qstate, rep: reply_info | None, rcode: int)` — test_unbound_shim@134,147,152, pfb_dns_proxy@411. Branches: 349, 352, 354.
- L358 `fire_query_response(qstate: module_qstate, response: Any)` — test_unbound_shim@164,176,181, pfb_dns_proxy@431. Branches: 362, 364, 366.
- L372 `__all__` — test_upstream_observer@57, test_unbound_shim@59, unbound_shim@444,446.
- L424 `_MISSING` — unbound_shim@444,470.
- L428 `_Saved()` — unbound_shim@434,443.
  - L429 `builtins` — test_unbound_shim@327,328,336,337,341,342,349,353, test_safesearch@95,96, unbound_shim@444,447,469,471,472,474.
  - L430 `module` — test_upstream_observer@58,64,65,66,67,97,106,130,138,139,160,166,184,316,383,384, test_unbound_shim@29,38,39,333,334,335,343, test_safesearch@101,243,257,270, test_privilege_drop@77,78, test_no_module@54,78,240,241, test_listen_errors@57,58, test_integration_unbound@234,365, test_hostile@78,155,194,222,282,308,314,363, test_frontend_e2e@50,259,270,281,288,297,307,363,407,436,459,481,482,483, test_dot@232,233,276, test_connection_limits@196,229,256,276,301,323,340,366,393, conftest@46,48,50, unbound_shim@455,456,460,475,478, pfb_dns_proxy@121,127,132,306,322,323,324,347,741,745,761,762.
  - L431 `module_dir` — test_upstream_observer@386,394,419,421,422,428,434,436, test_privilege_drop@80,93,213,233,234,244, test_no_module@243,292,293,304,305, test_listen_errors@60,115,129,147,166,190, test_frontend_e2e@356,359,394,473,487, test_dot@226,241,309, conftest@41,44,56,68,81, unbound_shim@442,444,448,449,451,453,479,480, pfb_dns_proxy@119,736.
- L434 `_saved` — unbound_shim@440,466.
- L437 `install(module_dir: str)` — test_unbound_shim@331,352, pfb_dns_proxy@119. Branches: 440, 446, 450, 452, 457.
- L463 `uninstall()` — test_unbound_shim@339, unbound_shim@458, pfb_dns_proxy@124,134. Branches: 467, 469, 470, 471, 475, 479.

#### src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py

- L8 `SIGNATURE` — test_proxyv2@11,12,13,14,18, proxyv2@19.
- L9 `_VERSION_PROXY` — proxyv2@19.
- L12 `header(src: tuple[str, int], dst: tuple[str, int], *, tcp: bool)` — test_safesearch@284,286, test_proxyv2@22,26,30,34,39,40,45,50, test_no_module@144,145,171, test_frontend_e2e@427,428, test_dot@262, frontend_helpers@208,230, pfb_dns_proxy@531,580,624,637,650. Branches: 15, 17, 19.

#### src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py

- L21 `DEFAULT_PORT` — pfsense_dot@86.
- L24 `DotConfigError()` — test_dot@121,141,145,175,178,207, pfsense_dot@43,47,68,70,77,80,92,113, pfb_dns_proxy@702.
- L29 `DotSettings()` — test_no_module@156, test_dot@166,174,177,192,195,278, test_connection_limits@70,394, pfsense_dot@62,85,97, pfb_dns_proxy@696.
  - L30 `port` — test_unbound_shim@136, test_unbound_clause_shape@75,133, test_safesearch@270, test_privilege_drop@92,226,230,263, test_no_module@128,161,178,205,256,315, test_listen_errors@170, test_integration_unbound@81,82,159,185,199,234,365,366,395,424,425,440,443, test_hostile@155,282, test_frontend_e2e@394,396,407,436,459, test_dot@61,71,137,224,240,257,329,332, test_connection_limits@196,229,323, frontend_helpers@50,60,67,194,342,343, pfsense_dot@86, pfb_dns_proxy@181,183,213,225,236,729,733,750.
  - L31 `chain_pem` — test_dot@61,81,86,88,137, pfsense_dot@104.
  - L32 `key_pem` — test_dot@61,137,193, pfsense_dot@104.
- L35 `_text(element: ET.Element, child: str)` — pfsense_dot@40,41,52,54,58,75,78,84.
- L39 `_decode(entry: ET.Element, kind: str, field: str, where: str)` — pfsense_dot@57,82,83. Branches: 42, 44, 46.
- L50 `_ca_chain(root: ET.Element, cert: ET.Element, where: str)` — pfsense_dot@82. Branches: 55.
- L62 `read_settings(path: str | os.PathLike[str])` — test_integration_unbound@361,420, test_dot@60,71,80,86,88,122,135,136,142,146, pfb_dns_proxy@700. Branches: 65, 67, 69, 73, 76, 79, 86.
- L90 `_refuse_passphrase()` — pfsense_dot@111.
- L97 `server_context(settings: DotSettings)` — test_privilege_drop@82, test_no_module@156, test_integration_unbound@366,425, test_dot@166,176,179,208,278, test_connection_limits@70,394, pfb_dns_proxy@701. Branches: 104, 110, 112.

#### src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py

- L41 `SOCKET` — test_upstream_observer@166, pfb_upstream_observer@92.
- L43 `_sock` — pfb_upstream_observer@51,61,62,91,92.
- L44 `_warned` — pfb_upstream_observer@96.
- L47 `init_standard(id, env)` — test_upstream_observer@97,106,130,139,316, pfb_dns_proxy@121. Branches: 49, 52, 55.
- L60 `deinit(id)` — pfb_dns_proxy@132. Branches: 61.
- L66 `inform_super(id, qstate, superqstate, qdata)` — implicit, literal lookup, or no static reader.
- L70 `operate(id, event, qstate, qdata)` — test_upstream_observer@160, test_hostile@308, test_frontend_e2e@288, pfb_dns_proxy@324. Branches: 71, 73.
- L80 `relay_upstream_response(qstate, response, **kwargs)` — test_upstream_observer@193,211,212,218,223,273,275,289,298, pfb_upstream_observer@55, pfb_dns_proxy@596. Branches: 82, 85, 91, 93, 95, 96.

#### src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py

- L84 `LOG_DIR` — pfb_dns_proxy@107.
- L85 `TCP_IDLE_TIMEOUT` — test_connection_limits@247, pfb_dns_proxy@539,540,546.
- L86 `RCODE_FORMERR` — pfb_dns_proxy@340,344.
- L87 `RCODE_SERVFAIL` — pfb_dns_proxy@351,381,410,412.
- L88 `MAX_QUERY_RRS` — pfb_dns_proxy@339.
- L89 `MAX_UDP_INFLIGHT` — pfb_dns_proxy@303.
- L90 `MAX_TCP_CLIENTS` — pfb_dns_proxy@304.
- L91 `TLS_HANDSHAKE_TIMEOUT` — test_connection_limits@357, pfb_dns_proxy@536.
- L92 `OBSERVER_SOCKET` — test_upstream_observer@107,129,166,314,419,422,428,436, test_no_module@268,316, test_integration_unbound@170, pfb_dns_proxy@747,749.
- L95 `MAX_REPORT_OPTIONS` — test_upstream_observer@264,282, pfb_dns_proxy@277.
- L96 `MAX_REPORT_OPTION_HEX` — test_upstream_observer@263,283, pfb_dns_proxy@285.
- L97 `MAX_REPORT_QNAME` — pfb_dns_proxy@275.
- L98 `Forward` — pfb_dns_proxy@327,384.
- L104 `ensure_stderr_sink()` — test_frontend_e2e@374,380, pfb_dns_proxy@117. Branches: 107.
- L111 `_stderr_before_boot` — pfb_dns_proxy@125,135.
- L114 `boot(module_dir: str)` — test_upstream_observer@379, test_privilege_drop@72, test_no_module@234, test_listen_errors@53, test_frontend_e2e@359,476, test_dot@228, conftest@44, pfb_dns_proxy@736. Branches: 120, 121, 123.
- L130 `shutdown(module: ModuleType)` — test_frontend_e2e@363, conftest@50, pfb_dns_proxy@762. Branches: 131.
- L138 `DropError()` — pfb_dns_proxy@146,157,768.
- L142 `lookup_user(name: str)` — pfb_dns_proxy@723. Branches: 143, 145.
- L149 `drop_privileges(account: pwd.struct_passwd)` — pfb_dns_proxy@735. Branches: 152, 156.
- L163 `_unmapped(host: str)` — pfb_dns_proxy@173. Branches: 165.
- L170 `proxy_endpoints(client: tuple[str, int], local: tuple[str, int])` — test_frontend_e2e@349, pfb_dns_proxy@530,578. Branches: 174, 175.
- L179 `parse_hostport(value: str)` — test_frontend_e2e@385,386,389, pfb_dns_proxy@690,741. Branches: 181.
- L189 `Listener()` — test_connection_limits@66,70,74,79,108,124,150,189,222,251,317,338,361, frontend_helpers@45,47, pfb_dns_proxy@204,227,230,233,471,726,727.
  - L190 `host` — test_unbound_clause_shape@133, test_listen_errors@115,122, frontend_helpers@50, pfb_dns_proxy@164,181,183,210,213,219,225,227,236,484,750, pfb_unbound@4593,4595,4597,4747,4762,4766,4768,4773.
  - L191 `tcp` — test_safesearch@277,282, test_no_module@141, test_integration_unbound@280,283,295,298,299,400,405, proxyv2@19, pfb_dns_proxy@195,214,219,227,480,484.
  - L192 `udp` — test_safesearch@277,282,288, test_no_module@141,142, test_integration_unbound@280,283,295,298,299,400,405, frontend_helpers@50,195, pfb_dns_proxy@195,216,236,481,482.
  - L194 `close(self)` — test_upstream_observer@69, test_unbound_clause_shape@105, test_privilege_drop@243, test_no_module@192,194,217, test_integration_unbound@194,202,203, test_hostile@170,232,276,293,369, test_frontend_e2e@446, test_connection_limits@130,147,167,203,206,210,237,266,332,347,375,403, frontend_helpers@53,170,200,201,217,257,272,292,317,352, dot_helpers@112, pfb_upstream_observer@62, pfb_dns_proxy@197,222,454,489,491,493,497,513,528,550,551,629,656,663,739, pfb_unbound@959,984,1016,1034,1040,1183,1203,1290,1310,2970,3964. Branches: 195, 196.
- L200 `ListenError()` — pfb_dns_proxy@225,237,731,768.
- L204 `bind(host: str, port: int, *, udp: bool)` — test_upstream_observer@88,129,346, test_privilege_drop@83, test_integration_unbound@151, frontend_helpers@50,139, dot_helpers@25, pfb_dns_proxy@219,236,447. Branches: 210, 212, 216, 220, 221, 223, 224.
- L230 `bind_all(listen: Sequence[str], port: int, *, udp: bool)` — pfb_dns_proxy@729,733. Branches: 234, 235, 237.
- L245 `_edns_for(query: dnswire.Message)` — pfb_dns_proxy@253,259,399. Branches: 247.
- L250 `_error(query: dnswire.Message, rcode: int)` — pfb_dns_proxy@340,344,351,417.
- L256 `_answer(query: dnswire.Message, msg: shim.DnsMsg)` — pfb_dns_proxy@418.
- L263 `_is_u16(value: object)` — pfb_dns_proxy@275,283.
- L267 `_upstream_report(data: bytes)` — pfb_dns_proxy@425. Branches: 270, 273, 275, 277, 279, 282, 283, 285.
- L297 `Frontend()` — test_upstream_observer@183,184, test_safesearch@101,270, test_no_module@54,128,161,178,205, test_integration_unbound@234,365,395,424, test_hostile@78,154,194,222,282,363, test_frontend_e2e@50,407,436,459, test_dot@276, test_connection_limits@33,53,276,301, frontend_helpers@58,64, pfb_dns_proxy@558,592,741.
  - L298 `__init__(self, module: ModuleType | None, upstream: tuple[str, int], timeout: float=5.0, max_udp_inflight: int=MAX_UDP_INFLIGHT, max_tcp_clients: int=MAX_TCP_CLIENTS)` — test_connection_limits@37, frontend_constants@61, pfb_unbound@3422. Fields: _clients, _malformed_reported, _observer, _servers, _tasks, _udp, max_tcp_clients, max_udp_inflight, module, tcp_overloaded, timeout, udp_inflight, udp_overloaded, upstream.
  - L321 `_operate(self, qstate: shim.module_qstate, event: int)` — pfb_dns_proxy@358,372,404.
  - L327 `resolve(self, wire: bytes, client_ip: str, forward: Forward)` — test_unbound_clause_shape@22, test_safesearch@102, test_no_module@55, test_hostile@80, test_frontend_e2e@51, frontend_constants@11, pfb_dns_proxy@543,582. Branches: 334, 337, 339, 341, 343, 347, 349, 357, 359, 361, 368, 373, 375, 377, 380.
  - L384 `_chase_cname(self, query: dnswire.Message, qstate: shim.module_qstate, forward: Forward)` — pfb_dns_proxy@376. Branches: 394, 401.
  - L406 `_send(self, query: dnswire.Message, qstate: shim.module_qstate, relay: bytes | None)` — pfb_dns_proxy@382. Branches: 409, 412, 414, 416.
  - L420 `relay_upstream_response(self, data: bytes)` — test_upstream_observer@193,211,212,218,223,273,275,289,298, pfb_upstream_observer@55, pfb_dns_proxy@596. Fields: _malformed_reported. Branches: 424, 426, 427.
  - L433 `serve_observer(self, path: str)` — test_upstream_observer@314,332,350,366, test_integration_unbound@237, pfb_dns_proxy@747. Fields: _observer. Branches: 437, 439, 442, 446, 453.
  - L460 `spawn(self, coro: Coroutine[Any, Any, None])` — pfb_dns_proxy@573.
  - L465 `_task_done(self, task: asyncio.Task[None])` — pfb_dns_proxy@463. Branches: 467.
  - L470 `serve_listeners(self, listeners: Sequence[Listener], context: ssl.SSLContext | None=None)` — frontend_helpers@60,67, pfb_dns_proxy@743,744. Branches: 477, 479, 481.
  - L487 `stop(self)` — test_upstream_observer@321,337,356,400,409, test_safesearch@279, test_privilege_drop@98,102, test_no_module@137,167,195,218,259,270, test_listen_errors@72,83, test_integration_unbound@241,372,402,429, test_hostile@171,200,235,296,368, test_frontend_e2e@419,449,464,493,498, test_dot@245,253,284, test_connection_limits@211,239,267,281,333,348,376,404, pfb_dns_proxy@754,757,758,760, pfb_unbound@3153,3159,4015. Fields: _observer. Branches: 488, 490, 492, 494, 501.
  - L505 `_turn_away(self, writer: asyncio.StreamWriter)` — pfb_dns_proxy@524. Fields: tcp_overloaded. Branches: 508.
  - L515 `_tcp_client(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter, context: ssl.SSLContext | None=None)` — test_connection_limits@42,306, frontend_helpers@192, pfb_dns_proxy@477. Fields: tcp_overloaded. Branches: 523, 527, 533, 535, 537, 538, 541, 544, 547, 553.
- L557 `_UdpServer()` — pfb_dns_proxy@482.
  - L558 `__init__(self, frontend: Frontend)` — test_connection_limits@37, frontend_constants@61, pfb_unbound@3422. Fields: frontend, transport.
  - L562 `connection_made(self, transport: asyncio.BaseTransport)` — implicit, literal lookup, or no static reader. Fields: transport.
  - L565 `datagram_received(self, data: bytes, addr: Any)` — implicit, literal lookup, or no static reader. Branches: 567, 568.
  - L575 `_handle(self, data: bytes, addr: Any)` — pfb_dns_proxy@573. Branches: 577, 583, 587.
- L591 `_ObserverServer()` — pfb_dns_proxy@451.
  - L592 `__init__(self, frontend: Frontend)` — test_connection_limits@37, frontend_constants@61, pfb_unbound@3422. Fields: frontend.
  - L595 `datagram_received(self, data: bytes, addr: Any)` — implicit, literal lookup, or no static reader.
- L599 `_ReplyCatcher()` — pfb_dns_proxy@619.
  - L600 `__init__(self, query_id: bytes, result: asyncio.Future[bytes])` — test_connection_limits@37, frontend_constants@61, pfb_unbound@3422. Fields: query_id, result.
  - L604 `datagram_received(self, data: bytes, addr: Any)` — implicit, literal lookup, or no static reader. Branches: 605.
  - L608 `error_received(self, exc: Exception)` — implicit, literal lookup, or no static reader. Branches: 609.
- L613 `_forward_udp(upstream: tuple[str, int], header: bytes, timeout: float, wire: bytes)` — pfb_dns_proxy@580. Branches: 617, 621, 623, 626.
- L632 `_TcpUpstream()` — pfb_dns_proxy@531.
  - L635 `__init__(self, upstream: tuple[str, int], header: bytes, timeout: float)` — test_connection_limits@37, frontend_constants@61, pfb_unbound@3422. Fields: _reader, _writer, header, timeout, upstream.
  - L642 `__call__(self, wire: bytes)` — implicit, literal lookup, or no static reader. Fields: _reader, _writer. Branches: 643, 645, 646, 655, 657.
  - L661 `close(self)` — test_upstream_observer@69, test_unbound_clause_shape@105, test_privilege_drop@243, test_no_module@192,194,217, test_integration_unbound@194,202,203, test_hostile@170,232,276,293,369, test_frontend_e2e@446, test_connection_limits@130,147,167,203,206,210,237,266,332,347,375,403, frontend_helpers@53,170,200,201,217,257,272,292,317,352, dot_helpers@112, pfb_upstream_observer@62, pfb_dns_proxy@197,222,454,489,491,493,497,513,528,550,551,629,656,663,739, pfb_unbound@959,984,1016,1034,1040,1183,1203,1290,1310,2970,3964. Fields: _reader, _writer. Branches: 662.
- L670 `parse_args(argv: Sequence[str] | None=None)` — test_upstream_observer@393, test_privilege_drop@40,41,91, test_no_module@227,228,255, test_listen_errors@67, test_frontend_e2e@393,395,486, test_dot@239,294,296, pfb_dns_proxy@688,767. Branches: 689, 691.
- L696 `_dot_setup(config_path: str)` — pfb_dns_proxy@724. Branches: 699, 702.
- L707 `serve(args: argparse.Namespace, *, stop: asyncio.Event | None=None, on_ready: Callable[[list[tuple[str, int]]], object] | None=None)` — test_upstream_observer@400, test_privilege_drop@98, test_no_module@259, test_listen_errors@72, test_frontend_e2e@493, test_dot@245, pfb_dns_proxy@767. Branches: 723, 724, 728, 730, 732, 734, 736, 737, 738, 742, 745, 746, 748, 752, 754, 756, 761.
- L765 `main(argv: Sequence[str] | None=None)` — test_privilege_drop@126,153, test_listen_errors@206, test_integration_unbound@243,374,404,431, pfb_dns_proxy@775. Branches: 766, 768.

#### src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py

- L15 `QR` — test_unbound_shim@268,289,298, test_safesearch@71,124,127, test_no_module@109, test_hostile@112,323,350, test_frontend_e2e@69,72,152,211,238, test_dnswire@28, frontend_helpers@88,120, unbound_shim@50, pfb_dns_proxy@252,258.
- L16 `AA` — test_integration_unbound@668, frontend_helpers@89, unbound_shim@50,245, pfb_dns_proxy@258.
- L17 `TC` — unbound_shim@50.
- L18 `RD` — test_unbound_shim@268, test_safesearch@124,127,152, test_no_module@107, test_hostile@112,315,350, test_frontend_e2e@69,72,98,152,209,238, test_dot@332, test_dnswire@28,45, frontend_helpers@41,88,120, unbound_shim@50, pfb_dns_proxy@252,258,399.
- L19 `RA` — test_unbound_shim@268, test_safesearch@71,124,127, test_integration_unbound@285,668, test_hostile@350, test_frontend_e2e@69,72,152,238, test_dnswire@28, frontend_helpers@89,120, unbound_shim@51, pfb_dns_proxy@252,258.
- L20 `CD` — unbound_shim@51,256, pfb_dns_proxy@252,258.
- L22 `CLASS_IN` — test_safesearch@153, test_dnswire@12, dnswire@93,380.
- L23 `TYPE_A` — test_unbound_shim@269,295, test_safesearch@40,42,43,45,47,49,51,52,53,54,55,57,117,153,193,209,246,260,283, test_no_module@41,42,142, test_integration_unbound@265,266,286,309,326,349,375,376,406,431,444,463,473,476, test_hostile@37,322, test_frontend_e2e@37,38,42,75,145,156,182,423,502, test_dot@43, test_dnswire@29,45,63,68,112,122, test_connection_limits@29, frontend_helpers@32, dnswire@358.
- L24 `TYPE_NS` — dnswire@62.
- L25 `TYPE_CNAME` — test_safesearch@36,139,223, test_integration_unbound@325,475, test_dnswire@65,76,78,124, pfb_dns_proxy@394, dnswire@65,360.
- L26 `TYPE_SOA` — test_frontend_e2e@90,122, test_dnswire@71,80,128, dnswire@66,362.
- L27 `TYPE_PTR` — dnswire@70.
- L28 `TYPE_MX` — test_frontend_e2e@88, test_dnswire@79, dnswire@72.
- L29 `TYPE_TXT` — test_safesearch@56,184,187, test_no_module@48, test_hostile@315,321, test_frontend_e2e@129,133, test_dnswire@66,125, dnswire@361.
- L30 `TYPE_AAAA` — test_safesearch@41,44,46,48,50,117,214,215, test_no_module@49, test_frontend_e2e@80,82,121, test_dnswire@52,64,123, dnswire@359.
- L31 `TYPE_SRV` — test_dnswire@91.
- L32 `TYPE_OPT` — test_safesearch@154,165, test_integration_unbound@641, test_frontend_e2e@101,159, test_dnswire@111, frontend_helpers@93,94, unbound_shim@206,255, pfb_dns_proxy@246, dnswire@125.
- L33 `TYPE_RRSIG` — unbound_shim@210.
- L35 `_TYPE_NAMES` — dnswire@86.
- L61 `_NAME_LAYOUTS` — dnswire@243.
- L75 `_MAX_NAME` — dnswire@184,185,233,234.
- L76 `_MAX_LABEL` — dnswire@182,183.
- L77 `_MAX_HOPS` — dnswire@224,225.
- L78 `_HEADER` — dnswire@266,268,269,271,302.
- L81 `WireError()` — test_hostile@91, test_dnswire@163,168,173,180,185,193,205,222,227,233,240, pfb_dns_proxy@343, dnswire@211,217,222,225,229,231,234,252,256,260,267,270,276,284,288.
- L85 `type_str(rtype: int)` — test_unbound_shim@232,245,283, unbound_shim@185,219, pfb_dns_proxy@350,362, pfb_unbound@2738,2742,3533,3535,3540,3543,3554,7261,7281,7542.
- L90 `Question()` — test_unbound_shim@269,289,298, test_hostile@315, test_dnswire@29,45,52,112, frontend_helpers@41, unbound_shim@248, pfb_dns_proxy@398, dnswire@109,279.
  - L91 `name` — test_upstream_observer@58,81,83,188,305, test_unbound_shim@30,50,58,59,65,67,108, test_unbound_clause_shape@95,99,102,104,122,131, test_safesearch@70,75,106,110,129,153,202,208,209,259,260, test_privilege_drop@64,70,126,127,133,140,151,185,186, test_integration_unbound@190,196,201,247,251,346,349,463,467,473,475,477,479,559,565,574,578,584,598,618,623,626,628,635,662,665, test_hostile@98,325, test_frontend_e2e@55,59,90,99,100,133, test_dot@203,209,258, test_dnswire@104,106,111,135,204, test_connection_limits@89, frontend_helpers@41,96,116,119, dot_helpers@36, conftest@24,46, unbound_shim@209,254,444,447,471,472,474, pfsense_dot@105, pfb_dns_proxy@144,146,350,354,362, dnswire@149,151,156,157,160,161,162,163,165,169,174,183,190,314,328,331,379,380, pfb_unbound@171,172,348,827,834,839,847,1516,1517,1518,1519,1520,2026,2033,2040,2050,2418,2419,2421,2666,2668,2669,2680,2681,3423,3426,3450,3458,3674,4407,4409,4411,4413,4851,4854,5278,5279,5285,5289,5320,5325,5358,5362,5363,5366,5370,5375,5376,5379,5383,5385,5395,5445,6287,6288,6366,6369,6370,6373,6384,6403,6469,6477,6727,6730,6731,6735,6795,6796.
  - L92 `qtype` — test_upstream_observer@81,83, test_unbound_shim@50,199, test_safesearch@110,123,129,130,131,153,237, frontend_helpers@41,119, unbound_shim@171,185,254, pfb_upstream_observer@87, pfb_dns_proxy@275,288,350,354,362,398, dnswire@279,329, pfb_unbound@7396,7398.
  - L93 `qclass` — test_unbound_shim@199, test_safesearch@153, test_hostile@311, unbound_shim@172,189,254, pfb_dns_proxy@354,398, dnswire@279,329.
- L97 `RR()` — test_unbound_shim@295, test_hostile@321,322, test_dnswire@68, frontend_helpers@94, unbound_shim@196,237,238,239, pfb_dns_proxy@245, dnswire@110,111,112,123,125,290,366,380.
  - L98 `name` — test_upstream_observer@58,81,83,188,305, test_unbound_shim@30,50,58,59,65,67,108, test_unbound_clause_shape@95,99,102,104,122,131, test_safesearch@70,75,106,110,129,153,202,208,209,259,260, test_privilege_drop@64,70,126,127,133,140,151,185,186, test_integration_unbound@190,196,201,247,251,346,349,463,467,473,475,477,479,559,565,574,578,584,598,618,623,626,628,635,662,665, test_hostile@98,325, test_frontend_e2e@55,59,90,99,100,133, test_dot@203,209,258, test_dnswire@104,106,111,135,204, test_connection_limits@89, frontend_helpers@41,96,116,119, dot_helpers@36, conftest@24,46, unbound_shim@209,254,444,447,471,472,474, pfsense_dot@105, pfb_dns_proxy@144,146,350,354,362, dnswire@149,151,156,157,160,161,162,163,165,169,174,183,190,314,328,331,379,380, pfb_unbound@171,172,348,827,834,839,847,1516,1517,1518,1519,1520,2026,2033,2040,2050,2418,2419,2421,2666,2668,2669,2680,2681,3423,3426,3450,3458,3674,4407,4409,4411,4413,4851,4854,5278,5279,5285,5289,5320,5325,5358,5362,5363,5366,5370,5375,5376,5379,5383,5385,5395,5445,6287,6288,6366,6369,6370,6373,6384,6403,6469,6477,6727,6730,6731,6735,6795,6796.
  - L99 `rtype` — test_safesearch@106,154,165, test_no_module@142, test_integration_unbound@247,641, test_frontend_e2e@55,81,90,101,122,133, test_dot@258, test_dnswire@20,62,71,111,135, frontend_helpers@93, unbound_shim@206,210,217,219,220,255, pfb_dns_proxy@246,394, dnswire@86,243,290,332,376,377,378.
  - L100 `rclass` — test_dnswire@111,135, unbound_shim@211,217,220, dnswire@290,332,374,375.
  - L101 `ttl` — test_unbound_shim@230, test_safesearch@165, test_dnswire@20,111,136, unbound_shim@157,208,214,224,244, pfb_dns_proxy@247, dnswire@290,332,372,373,380, pfb_unbound@2750,2751,3640,3641,3648.
  - L102 `rdata` — test_upstream_observer@432, test_unbound_shim@311, test_safesearch@106, test_privilege_drop@246, test_no_module@142,294,306, test_listen_errors@81, test_integration_unbound@247,641, test_hostile@383, test_frontend_e2e@55,81,91,133, test_dot@258, test_dnswire@20,69,70,82,92,111,135, unbound_shim@193,210,211,213,223, pfb_dns_proxy@398, dnswire@195,332,333.
- L106 `Message()` — test_unbound_shim@266,289,298, test_safesearch@71,100,105, test_integration_unbound@638, test_hostile@315,323,336,349,352,356,377,390, test_frontend_e2e@54, test_dot@332, test_dnswire@26,45,112, test_connection_limits@87, frontend_helpers@41,87,97,121, unbound_shim@248, pfb_dns_proxy@245,250,253,256,260,340,344,384,399,406, dnswire@264,272,299.
  - L107 `id` — test_unbound_shim@27, test_safesearch@71,124,235,240,254, test_no_module@101,109,317, test_hostile@112,299,312,378,379,382,391,395, test_frontend_e2e@69,211,233,267,278,292,294,304,452,467, test_dnswire@51, test_connection_limits@112,207,264,284,373,408, frontend_helpers@97,121, pfb_upstream_observer@55,72,74,76, pfb_dns_proxy@253,260, dnswire@303, pfb_unbound@1558,1562,1566,1570,1579,7303,7308,7351,7360,7363,7370,7378,7380,7383,7422,7427,7439,7464,7469,7504,7509,7628,7648,7669,7673,7687,7697,7701.
  - L108 `flags` — test_upstream_observer@83, test_unbound_shim@230,262, test_safesearch@124,152, test_no_module@109, test_integration_unbound@285,668, test_hostile@42,112,352, test_frontend_e2e@69,98,211, test_dnswire@16,51, frontend_helpers@88,97,120,121, unbound_shim@156,244,245,256,284, pfb_upstream_observer@88, pfb_dns_proxy@252,253,258,260,275,291,337,340,344,354,402, dnswire@116,120,272,304, pfb_unbound@3930,3932,3933,3934,5920.
  - L109 `questions` — test_safesearch@70,71,75,110,129,153, test_no_module@101, test_integration_unbound@623, test_hostile@352, test_frontend_e2e@74,99,233, test_dnswire@52,97,104,106,204,218, frontend_helpers@96,97,115,121, unbound_shim@251, pfb_dns_proxy@253,260,346, dnswire@279,305,327.
  - L110 `answers` — test_upstream_observer@432, test_safesearch@106, test_privilege_drop@246, test_no_module@142,294,306, test_listen_errors@81,120,171,194, test_integration_unbound@247,299, test_hostile@98,124,299,325,383,395, test_frontend_e2e@55,81,89,100,122,299, test_dot@258, test_dnswire@53,62,68,69,70,82,92, test_connection_limits@284, frontend_helpers@95,96,97, unbound_shim@256, pfb_dns_proxy@401,402, dnswire@280,306,330.
  - L111 `authority` — test_unbound_shim@241,312, test_frontend_e2e@90,91,122,299, test_dnswire@53,71, frontend_helpers@97, unbound_shim@242,243,256,279, pfb_dns_proxy@260, dnswire@280,307,330, pfb_unbound@370,7420,7645.
  - L112 `additional` — test_unbound_shim@291,312, test_safesearch@154,160,165, test_integration_unbound@640, test_frontend_e2e@101, test_dnswire@53,113, frontend_helpers@41,93,97, unbound_shim@242,243,255,256,279, pfb_dns_proxy@246,259,260, dnswire@280,308,330.
  - L115 `rcode(self)` — test_unbound_shim@129, test_safesearch@124,209,221,245,259, test_privilege_drop@266, test_no_module@101,109,317, test_integration_unbound@285,298,668, test_hostile@112,123,175,202,299,382,395, test_frontend_e2e@69,89,116,117,122,124,211,216,233,252,261,271,282,299,308,467, test_dot@287,333, test_dnswire@51, test_connection_limits@112,207,264,284,373, frontend_helpers@88, unbound_shim@353, pfb_dns_proxy@252,368,409,412,416,417, pfb_unbound@2582,3936.
  - L119 `opcode(self)` — test_dnswire@51.
- L123 `make_opt(udp_size: int=1232, *, do: bool=False)` — test_unbound_shim@274,289, test_dnswire@110, frontend_helpers@40, pfb_dns_proxy@247. Branches: 125.
- L131 `_label_text(label: bytes)` — dnswire@144. Branches: 133, 134, 136.
- L143 `labels_to_text(labels: list[bytes])` — dnswire@195,279,290.
- L147 `name_to_labels(name: str)` — unbound_shim@181,276, dnswire@190,314,379. Branches: 149, 151, 156, 158, 160, 163, 164, 172, 173, 180, 182, 184.
- L189 `encode_name(name: str)` — test_safesearch@36,139,223, test_integration_unbound@325,475, test_hostile@120, test_dnswire@102,199,208,213, unbound_shim@176, dnswire@354,360.
- L193 `name_from_rdata(rdata: bytes)` — pfb_dns_proxy@398.
- L198 `_read_labels(data: bytes, pos: int)` — dnswire@195,250,274,282. Branches: 209, 210, 213, 214, 215, 216, 219, 221, 224, 228, 230, 233.
- L242 `_expand_rdata(data: bytes, rtype: int, start: int, end: int)` — dnswire@290. Branches: 244, 248, 249, 251, 255, 259.
- L264 `parse(data: bytes)` — test_upstream_observer@432, test_unbound_shim@26,276,299, test_safesearch@69,75,102,110,150,160,165,186,283, test_privilege_drop@231,263, test_no_module@100,101,108,142,294,306,315, test_listen_errors@81, test_integration_unbound@247,284,298,299,623,667, test_hostile@92,97,111,123,124,175,202,299,325,345,371, test_frontend_e2e@68,74,80,88,97,121,128,145,182,210,216,232,233,252,261,271,282,298,308,423,452,466,502, test_dot@258,287,333, test_dnswire@50,61,81,91,96,103,105,113,164,169,174,181,186,194,204,206,217,223,228,234,241, test_connection_limits@92,283,408, frontend_helpers@114, pfsense_dot@66, pfb_dns_proxy@342,365,401, pfb_unbound@5296,5600,5652. Branches: 266, 269, 273, 275, 280, 281, 283, 287.
- L299 `encode(message: Message)` — test_upstream_observer@180, test_unbound_shim@276,299, test_safesearch@71, test_hostile@315,323,351, test_frontend_e2e@133, test_dot@332, test_dnswire@38,46,72,112, frontend_helpers@42,91,97,122, pfb_upstream_observer@92, pfb_dns_proxy@253,260,400, dnswire@169,178,341, pfb_unbound@172,187,189,196,204,1494,2408,3329,5953,6804. Branches: 316, 318, 321, 327, 330.
  - L313 `put_name(name: str)` — dnswire@328,331. Branches: 316, 318, 321.
- L340 `_txt_rdata(rest: str)` — dnswire@361. Branches: 342.
- L347 `_soa_rdata(rest: str)` — dnswire@362. Branches: 349, 352.
- L357 `_TEXT_RDATA` — dnswire@376,378.
- L366 `rr_from_text(line: str)` — test_unbound_shim@271,272,296,297, test_hostile@352, test_dnswire@31,32,33,34,36,134,155, frontend_helpers@95,96,121, unbound_shim@278. Branches: 369, 372, 374, 376.

## Outside my lens

Concrete behavioral issues are marked in the candidate table.

## Not checked

No target code, tests, Docker containers or appliance services were run. External Unbound callback dispatch and FreeBSD/asyncio details are assumed where static callers cannot prove them. The symbol appendix is a static index; individual branches and parameters without a specific consumer traced above have no independent six-obligation verdict. Repository history was unavailable in the replay. No later project history was consulted.
