# Cleanup review — run A — pfBlockerNG/pfBlockerNG#3517

Snapshot `8ce115ea7e36968faba216c9769fa5c4b268c29b`. Static discovery. Python scope. Paths below are relative to the replay checkout. In the tables, `P/` is `src/usr/local/pkg/pfblockerng/dns_proxy/` and `T/` is `tests/dns_proxy/`.

## Candidates

| ID | Reach | Confidence | Location | Mechanism and scenario | Consequence |
|---|---|---|---|---|---|
| C01 | n/a | sure | P/pfb_dns_proxy.py:347,687,736 | The only appliance launch command, `pfblockerng.inc:4061`, omits `--no-module`. The old DNSBL gate at `pfblockerng.inc:12532` still ties the Resolver move to DNSBL. Forward-only is therefore exercised here by standalone/test invocation only. | Wire it into the service for the amended issue requirement. If this head is kept on the DNSBL-only design, remove the flag, three no-module branches and associated test matrix (317 lines in the dedicated file plus the integration/privilege cases). |
| D01 | supported | sure | P/pfb_dns_proxy.py:736; src/usr/local/pkg/pfblockerng/pfblockerng.inc:4061,12532 | Outside lens. With pfB-DNS selected and DNSBL disabled, the appliance requests a Resolver restore. The command could only boot the module even if PHP retained the service. Neither PHP path reaches the forward-only Python entry point. | The operator cannot get the amended issue's pfB-DNS-on/DNSBL-off behavior. Unit and Docker tests launch Python directly and can pass regardless of wiring. |
| C02 | n/a | sure | P/pfb_dns_proxy.py:303–304,710–711 | The only production `Frontend` construction uses both cap constants and the only production `serve` call passes no `stop` or `on_ready`. The overrides exist for tests that force caps and use in-process startup. | Read cap constants at use sites and keep the stop/readiness control in a shared test harness, or isolate the bind/start helper tests need. Drop four override parameters and associated callback/default-path branches if that preserves the test barriers. |
| C03 | n/a | sure | P/pfb_dns_proxy.py:678,690,741 | Rc never overrides the timeout. The CLI parses and validates the upstream, discards the tuple, then parses it again after module boot. The parser and constructor repeat the five-second default. | Parse once and use one timeout default. Remove the operator timeout flag if standalone configuration is out of scope. |
| C04 | n/a | likely | P/pfb_dns_proxy.py:163–175,673–685,723–725 | Rc supplies explicit unscoped addresses and the loopback upstream, as well as a nonzero client port, module directory, and user. PHP excludes scoped/link-local addresses at lines 4003–4005. The proxy uses `create_server` without `dualstack_ipv6=True`; UDP is bound on the same concrete address. Mixed-family wildcard fallback, bracketed IPv6 upstream, and the empty-list fallback are exercised by direct helper/CLI tests, with no appliance invocation found. | Shrink the appliance address/CLI surface and the tests that pin prototype defaults. An intentionally supported standalone command, or a supported mapped-address case on pfSense, would justify retaining the corresponding branch. |
| C05 | n/a | sure | P/pfb_dns_proxy.py:356–364 | Both module modes separately call the forwarder and log the same no-reply warning. The wire failure in either mode is constructed as SERVFAIL. The module path also needs its reply callback. | Share the initial forwarding warning/failure handling while retaining the module-only callback. One warning format and one timeout-to-failure decision. |
| C06 | n/a | sure | P/pfb_dns_proxy.py:745–749 | Every module-enabled start opens the observer socket. PHP enables the only sender only in forwarding mode (`pfblockerng.inc:12290`). The decision callback itself returns immediately when `pfb.get("forwarding")` is false (`pfb_unbound.py:3926`). | Avoid creating/chmodding/unlinking the observer socket and reporting failures for recursive-only starts. Use the same forwarding flag that gates the callback. |
| C07 | n/a | sure | P/unbound_shim.py:103–107,346; P/pfb_dns_proxy.py:411 | Cache and local reply callback registration are required by `pfb_unbound.py:1562,1566`, which fails init if registration returns false. Proxy dispatch only looks up reply, reply_servfail and query_response. Tests inspect the other stored entries. | Keep the two success stubs for unchanged module init. Remove the two never-dispatched callable entries and their test expectations. |
| C08 | n/a | sure | P/unbound_shim.py:128–131,155–165,212–224,245 | Production walks `an_numrrsets`, `rk.type_str`, `entry.data.count` and `rr_data[:count]`, and reads flags/TTL. It never uses `rrsig_count`, `rr_ttl`, `ns_numrrsets`, `ar_numrrsets`, `rrset_count` or `authoritative`. Inserting signature bytes above the consumable count preserves grouping, but consumers do not reach those bytes. | Keep answer-set grouping, the effect of covered signatures on grouping and the effective TTL. Drop the unused fields/counts, signature payload tracking and tests that pin the unused surface. |
| C09 | n/a | sure | P/unbound_shim.py:175–189,261–279,291–335 | `qname`, `qclass_str`, `DNSMessage.default_ttl`, `DNSMessage.question`, `ReplyAddr.port`, `module_env.cfg/worker`, and `module_qstate.query_flags` have no production reader. The real module always builds DNSMessage with four arguments, never reads raw qname or class text, only passes env to registrars and only reads the reply address. The proxy passes client port zero at both query-state call sites. `DNSMessage.additional` is never populated by the shipped module. | Remove those fields/arguments and the unused additional-section input of the text-message builder. Keep wire additional sections and `qclass` where a question is built. Keep `MeshReply.next` as a sentinel for the real traversal. |
| C10 | n/a | sure | P/unbound_shim.py:308–335; P/pfb_dns_proxy.py:321 | Every extension-state operation uses module ID 0. Sixteen slots and the test for an independent second slot model a module chain that this process never runs. The real module writes `no_cache_store` but the proxy and its cache stubs never read it. | Keep the indexable shape needed by the bound module if useful, with one backing value. Remove the second-slot contract and initializer for the write-only field if the unchanged module can assign it dynamically. |
| C11 | n/a | sure | P/unbound_shim.py:42–70,283,372 | The injected module only references `PKT_QR`, `PKT_RD`, `PKT_RA`; test code supplies AA and AD. `MODULE_WAIT_SUBQUERY` and `sec_status_indeterminate` appear in the module's type-only import list and have no runtime lookup there. `sec_status_bogus` and `sec_status_secure` are never consumed here. The real module assigns `rep.security` but the proxy serializer never reads it. | Trim unused flag conversions and runtime exports, adjust the test that requires every type-checker import and retain any sentinel that the unchanged module actually names or writes. |
| C12 | n/a | sure | P/unbound_shim.py:29–40; P/dnswire.py:22–58; P/pfb_dns_proxy.py:86–87 | DNS RR/class code numbers occur in both shipped files and several shim names also repeat values from the dev stub. Related numeric literals include the DNS header format and DO bit in both wire and frontend code. The stub carries a test instance registry and does not build production replies. | Reuse the production wire constants in the shim, where names have the same meaning, and share the wire header/DO definitions. Keep the dev stub distinct and the PKT-to-wire translation where values differ. |
| C13 | n/a | sure | P/dnswire.py:119–125 | Only tests read `Message.opcode` and supply a custom OPT size. Production tests opcode from header before it parses and always creates an empty 1232-byte OPT. | Remove the property and size parameter. Use a literal RR for the shim's 4096-byte test input. |
| C14 | n/a | sure | P/pfb_dns_proxy.py:696–704,724,732–733 | The caller only uses `DotSettings.port`, yet `_dot_setup` returns the complete settings object carrying both PEM byte strings. The `serve` coroutine holds that reference through its wait until process shutdown. | Return the port with the context so the PEM objects can be collected once the context is built. Remove the synthetic missing-`unbound` XML element at P/pfsense_dot.py:74 by handling it with the same missing-ref error. |
| C15 | n/a | likely | P/pfb_upstream_observer.py:43–57,80–92; P/pfb_dns_proxy.py:267–291 | Sender and receiver each maintain an implicit JSON contract. Sender hex-encodes all EDNS options on every upstream response. The actual consumer `_parse_ede_options` only uses code 15 and the first two bytes plus optional text. Receiver creates a full `DnsMsg` and empty RR structures for a callback that only reads `response.rep.flags`. | Carry just EDE options and the flags-bearing response shape. Keep classification in the shipped module. Consider a single schema owner only if it can be staged into Unbound's chroot without more machinery than the duplication. |
| C16 | n/a | likely | P/pfb_dns_proxy.py:84,104–108; P/unbound_shim.py:424–481 | The proxy separately knows the shipped module's log directory and installs a fallback based on directory writability, while the actual stderr destination and failure branch live in the shipped module. Because the daemon loads a single module once and exits on startup failure, restoring arbitrary preexisting builtins and a previous `pfb_unbound` import chiefly serves the in-process tests. | Keep shutdown and stderr restoration needed on real process exit. Consider isolated app startup or installing names on the loaded module itself to shrink global-save bookkeeping. Verify any runtime dynamic global lookup before replacing builtins injection. |
| C17 | n/a | sure | P/pfb_dns_proxy.py:10–19,670–687; src/usr/local/pkg/pfblockerng/pfblockerng.inc:4061 | CLI docs, argparse defaults and rc repeat 53/5353, `/var/unbound` and `/cf/conf/config.xml`. Parser also accepts `--user` absent (keeps original identity), while the production launcher always requests unbound. | Choose one owner per default. Require or hardcode appliance invariants only where direct CLI deployment is outside scope. Keep the unknown-user and OS-drop failure branches. |
| C18 | n/a | sure | T/test_listen_errors.py:51–85; T/test_upstream_observer.py:376–412; T/test_no_module.py:232–273 | The same quiet real-module boot monkeypatch and serve-until-ready task/future teardown appear verbatim or with a boot counter in these files, plus partial copies at `test_dot.py:226`, `test_frontend_e2e.py:476` and `test_privilege_drop.py:71`. Some copies wait on readiness alone, while others surface a startup exception immediately. | One fixture for quiet boot and one context manager for deterministic in-process startup/teardown. Remove several dozen lines and make all cases expose early startup errors. |
| C19 | n/a | sure | T/test_unbound_clause_shape.py:80–105; T/test_integration_unbound.py:149–152,173–203 | Both container lifecycles probe Docker and build the same Debian image, bootstrap logs, wait for the same marker and remove the container. Clause tests import private helper functions from a collecting test module. The integration port picker is identical to `dot_helpers.py:23`. | Share the Docker lifecycle and one port picker. Keep the distinct isolated-network and host-network configurations. |
| C20 | n/a | sure | T/test_unbound_clause_shape.py:51–58,113–116 | The Python test scrapes a PHP test's expected literal through two regexes and Python's string literal parser. The first Python assertion rechecks the shape of the expectation rather than running the writer. The socket assertion then listens using that same expectation. | Use actual generator output or a shared fixture read by both suites. Remove the regex/literal parser and test of the test literal, while keeping the real socket assertion. |
| C21 | n/a | sure | T/test_no_module.py:105–220 | FORMERR/QR skips and TCP/UDP capacity checks run before module behavior and share the same branches. Separate no-module tests retest those branches through large duplicate scenarios. The no-module transports have a real independent forwarding need, already covered by real Unbound tests. | Keep the direct no-module relay, absent module directory and production launch assertions. Parameterize genuinely mode-dependent behavior and collapse redundant cap/header tests, around 60–100 lines. |
| C22 | n/a | sure | T/test_safesearch.py:157–180,250; T/test_frontend_e2e.py:274 | The absent-OPT chase is asserted in a standalone test and as one row of the DO-bit table. The no-planted-referral failure also appears in both suites, with the SafeSearch two-row test checking no second upstream query. | Fold the absent-OPT test into its existing table and retain the stronger malformed-referral test. Roughly 15–25 test lines. |
| C23 | n/a | likely | T/test_privilege_drop.py:121–140; T/test_listen_errors.py:201–231 | Each pair separately pins detailed CLI output for the same exit path under direct `main` and a subprocess. Direct cases uniquely check bind/boot was not reached. Child cases uniquely check process exit and stderr ownership. | Keep one concise process-level contract and the ordering assertion where it matters. Avoid repeating every output line in both layers. |
| C24 | n/a | sure | T/test_safesearch.py:105; T/test_frontend_e2e.py:54; T/test_integration_unbound.py:246 | Identical parsed-answer list projections appear in three suites, one with an added parse. Identical length prefixing helpers appear at `test_connection_limits.py:83` and `test_no_module.py:58`. The shared TCP and DoT exchange helpers repeat the length-framed request/reply body. | Merge repeated test protocol operations where a shared helper improves clarity. Keep independent hand-packed codec vectors. |
| C25 | n/a | likely | T/hang_guard.py:18–31; T/test_hostile.py:243–256 | Local SIGALRM fixture reimplements pytest-timeout's role, exposes a new test-only env knob and takes a subprocess test to validate itself. Pyproject already pins pytest-timeout in the smoke group (line 78). It is absent from dev today. | Use the existing plugin if this guard is needed in default CI and promoting the dependency is acceptable. Keep the stdlib guard if dev dependency changes are undesirable. Drop plugin-style configurability/self-test if existing bounded waits are enough for this suite. |
| C26 | n/a | likely | T/test_connection_limits.py:172–178,415–447 | A single malformed-client regression has its own traceback-search abstraction and four test cases for the predicate. Captured logging and stderr are separate channels, but pytest provides captured text and records directly. | Make the regression assert directly on the channels that can report the exception. Remove the standalone predicate tests if those channels remain covered. |
| C27 | n/a | sure | T/test_integration_unbound.py:50–51; T/frontend_constants.py:49–50; T/test_connection_limits.py:29; T/test_dot.py:43; T/test_hostile.py:37 | Identical allowed/upstream answer fixtures and loopback client IDs are repeated. The integration suite omits the broader helper's shared port selector. | Use shared constants where the same meaning is intended. Keep group-policy IDs separate from unrelated ACL fixtures if their values may change independently. |
| C28 | n/a | suspicion | T/test_hostile.py:320–325; P/dnswire.py:313–325 | Compression machinery maintains suffix offsets and a 14-bit limit. For the shipped module, only synthetic replies and one single-question chase use the encoder. Large ordinary resolver replies relay their original bytes. The >16 KiB test uses artificial payload. | Consider emitting uncompressed synthetic replies if they fit normal client limits. If reducing reply size is a real requirement, retain compression and the limit. Settle by bounding synthesized message sizes for all supported SafeSearch answers and blocked responses. |
| C29 | n/a | sure | T/test_privilege_drop.py:212–241; T/frontend_helpers.py:321–352; T/test_dot.py:308–340 | The real-process tests repeat launch, stderr readiness parsing, a child-kill watchdog, signal shutdown and collection. Privilege testing varies the interpreter, already supported by the shared harness. The encrypted-key case differs in stdin and diagnostic collection. | Use the existing harness for the privilege case and share the readiness parser with the encrypted-key case if useful. Keep that test's pipe and terminal conditions. |
| C30 | n/a | likely | T/test_integration_unbound.py:505–548,568–590 | The full set of upstream classification cases runs twice through Docker. The observer transfers raw flags and option data and invokes the unchanged classifier at `pfb_unbound.py:3935–3936`. Existing `tests/test_upstream_block.py:48–229,269` exercises classifier policy and option decoding. | Retain real boundary checks for raw RA/AA, EDE data and client EDNS independence. Leave the classification truth table at the unit boundary unless a case changes what Unbound or the socket actually delivers. |
| C31 | n/a | sure | T/dot_helpers.py:29; T/test_connection_limits.py:48–70,87 | No caller overrides `make_certificate`'s filename base or the `_ask` name with anything besides the two known targets. The plain TCP fixture builds a TLS context and writes a trust file although the plain branch reads neither. | Drop the unused filename parameter. Keep `_ask`'s name parameter because it actually selects allowed/blocked. Skip cert/context setup for the plain test fixture. |
| C32 | n/a | sure | T/test_proxyv2.py:17–19,37–40 | The four hand-built complete vectors already compare signature and length bytes. The dedicated signature assertion additionally pins a module name that callers never read. The length loop checks two expected literals against themselves. | Keep the exact header vectors and remove the two duplicate definition-level checks unless the public signature constant is itself a supported interface. |
| C33 | n/a | likely | P/pfb_dns_proxy.py:394–396,403–404 | The only shipped producer of restart state is the SafeSearch branch in `pfb_unbound.py:7366–7383`. It sets the state only after successfully building one CNAME followed by the cache stub succeeding. The no-referral and repeated-restart cases require patched/artificial modules in the current tests. | Keep a concise invariant/failure outcome at the ABI boundary. The multiple synthetic guard cases can go if the review confirms that corrupted restart payloads are impossible for the shipped module. |
| D02 | supported | sure | T/test_unbound_clause_shape.py:61–76,128–135 | Outside lens. Before comparing sockets, the test discards every non-loopback row. If the generated clause also caused an undesired non-loopback bind, the remaining loopback set could still match. | The test only establishes the loopback set, despite saying Unbound holds only those sockets. |
| D03 | latent | sure | P/unbound_shim.py:443–450 | Outside lens. Install mutates builtins and sys.path before `os.chdir`, which is outside the rollback try block. A missing or unreadable non-default module directory raises there. | An in-process caller is left with injected names and stale `_saved` state. The supervised process exits, which bounds the appliance impact. |
| D04 | supported | likely | P/pfb_dns_proxy.py:642–659 | Outside lens. The retry exception set covers expiry while reading a reply on an already-used connection, as well as a peer closing before a new write. If Unbound accepted a query on the reused connection and is simply slow, the proxy submits it again on a fresh connection. | Unbound can process/log the query twice and the client can wait up to another timeout budget. Ordinary query replay is observable without relying on DNS updates. |
| D05 | latent | sure | P/pfb_dns_proxy.py:445–456 | Outside lens. If bind succeeds and chmod or datagram endpoint creation then fails, the exception path closes the Unix socket without unlinking the bound path. `stop` cannot see it because `_observer` was never assigned. | A failed observer startup leaves the pathname behind until the next successful stale-socket replacement. |
| D06 | supported | likely | T/test_hostile.py:292; .agents/context/lang-python.md | Outside lens. The closed-upstream test advances after a fixed delay. Elapsed time is neither EOF nor the completion of the fake's close. | A slow runner can test a different upstream state than intended. Use an explicit closure barrier. |

## Inventory verdicts

Columns correspond to the lens obligations. **U** used, **S** supersession, **D** duplication, **T** production test seams, **N** stated need, **P** scope. Candidate IDs name exceptions. A dash means the obligation does not apply to a test or a unit that replaces no prior behavior. The syntax-level appendix lists individual units and lexical consumers, including branches and test fixture declarations. Lexical matches are leads, particularly for generic fields. The grouped verdicts below supply the semantic evidence. Rows with incomplete reach or source evidence are marked assumed or unexamined.

| Scope and units | U | S | D | T | N | P |
|---|---|---|---|---|---|---|
| P/pfb_dns_proxy.py:55–157, lifecycle imports/constants, stderr setup, `boot/shutdown`, user lookup/drop | Rc runs main. serve binds, calls drop, imports module, starts watchers, then deinit restores stderr. Unknown user precedes binding, OS failure reaches the main error. | Existing Unbound module boot still serves toggle-off and is needed. | C16 | Root-to-root and test spies exercise same syscalls as unbound. Stderr save serves normal process exit. | Privileged ports and file ownership. Handling missing log dir has an observable stderr sink. | Holds except C16's restoration machinery question. |
| P/pfb_dns_proxy.py:163–239, endpoint normalization, hostport parser, listener record, bind/close/bind_all | UDP and TCP callers normalize peers and build headers. serve uses parsed upstream. bind-all creates plain TCP+UDP and DoT TCP, collecting warnings for individual failures and closing partial bind. | No old proxy transport remains in snapshot. | C03, C04 | C04. Port zero and mixed-family synthetic tuples feature in tests. Scope stripping can reflect peer info on IPv6, separate from PHP's bind filtering. | Address isolation and privilege order hold. Wildcard branch need assumed. | C04. |
| P/pfb_dns_proxy.py:245–291, EDNS, error/answer and report parsing | resolve/_send/_chase call serializers. The observer receive handler consumes all five report fields; pfb module consumes EDE/flags/client/name/type. Size/type and malformed/once branches protect observer parsing. | Existing upstream classification remains the toggle-off path and is called unchanged with the observer. | C12, C15 | No special production branch only for tests beyond carrying unconsumed adapter state. | Error/answer/DO preservation needed. The chosen individual report caps and JSON-wide option collection have assumed need at this granularity. | C15. |
| P/pfb_dns_proxy.py:297–418, constructor/state, resolve, MODDONE, chase, send | Listener protocols call resolve. NEW and MODDONE run against shipped module. Relay shortcut preserves original bytes. SafeSearch in pfb_unbound.py:7338–7383 writes restart state and consumes combined answers. Error/empty/repeated restart has one common terminal result. | Existing module code needed unchanged. | C05 | C01, C02. Unchanged module normally plants one CNAME before asking for restart. Cases that only patched operate can make remain defensive, with need assumed. | Real synthesis, filtering and compatibility need. Forward-only intended by amended issue. | C01 and C02 current production mismatch. |
| P/pfb_dns_proxy.py:420–503, observer dispatch/socket, spawned UDP tasks, listener start and stop | serve owns startup/shutdown. Receiver dispatches; stale socket and foreign-file branches are relevant to restarts. UDP spawn owns outstanding tasks; close releases all registered endpoints. Binding metadata is used by startup log and readiness tests. | No prior Python socket path known. | C06, C15 | C02. | Private observer and task shutdown paid for by runtime. Recursing-only observer C06. D05 records a failure branch. | Runtime in scope. |
| P/pfb_dns_proxy.py:505–665, TCP/DoT/client count, UDP count, protocols/forwarders, retry | Both transports use same resolver. TCP caps before STARTTLS, read/handshake/drain have separate purposes. UDP dispatch uses its counter before spawning. Reply ID guard and connected socket distinguish replies. TCP has reusable upstream lifetime while UDP needs separate datagrams. | No predecessor forwarding path in snapshot. | The transport lifetimes require separate connection handling. | C02 cap overrides. | Need for caps, deadlines and real address established. Reused-stream retry need only established for idle close, D04. | Holds. |
| P/pfb_dns_proxy.py:670–775, parser flags, DoT setup, bind-before-drop startup, readiness and main | Rc uses listen/port/upstream/module-dir/user and dot/config when enabled. Main converts anticipated service failures to code 1. Module and plain/DoT setup paths have different failure policies. C01/C02/C03/C17 cover unused variation. | Existing Python launcher reused. No alternate in-scope entry point found. | C03, C17 | C02 and test-only use of some CLI flexibility. | TLS degraded startup and signal shutdown are required. C14 carries startup PEMs longer than needed. | C01/C02/C04/C14/C17. |
| P/dnswire.py:14–125, flags/codes/maps/records/OPT | Frontend/shim parse, label and serialize. TC is mapped only for an unused shim flag. `TYPE_SRV`/some codes are named only by tests or by duplicated lookup values. Message ID/flags/questions/sections/rcode flow into parse/encode and relay. | Existing Unbound wire handling remains needed; no existing stdlib-only proxy wire utility found. | C12 | C11, C13 | OPT needed for DO. Individual type-name mappings beyond module-visible QTYPE or reply logging assumed. | C11–C13. |
| P/dnswire.py:132–293, labels, wire parser, RDATA layouts, length/hop guards | `parse` processes client/Unbound packets, `qname_list` uses name_to_labels, chase resolves a CNAME rdata name. Expanded name RDATA serves logging and CNAME inspection. Decoder does not mutate passthrough bytes. Guards support bounded processing. | No older production Python decoder found. | Module's convert_other reads Unbound's length-prefixed RDATA, a different interface. | Legacy RFC 1035 layouts can enter through wire. Actual occurrence of all obsolete RR types unexamined. | Generic parsing is justified for resolver traffic. RFC 3597 §4 gives the reason to expand well-known RDATA. | Holds, with legacy-type exercise assumed. |
| P/dnswire.py:299–380, serializer, compression, RR text conversion/validation | _error/_answer/chase call encode. Shipped module emits A/AAAA/CNAME/TXT/SOA through DNSMessage, with RR text errors needing a false result. | No replacement of deployed equivalents. | Wire name encoding is repeated inside _expand_rdata; share the label-to-wire assembly only if clearer. | Compression's large-output branch appears in a synthetic test. | C28 for compression. `_txt_rdata` and `_soa_rdata` are paid for by python_control and NODATA. | Holds subject to C28. |
| P/proxyv2.py:5–19, signature, version, header arguments and family branches | Both client transports pass source/dest, both boolean branches matter. Mixed-family guard duplicates a guarantee provided by proxy_endpoints for production callers. | Existing Unbound PROXYv2 reader remains required. | C04 for overlapping defense, Python producer and Unbound reader have distinct roles. | Direct guard tests do not establish mismatched producer inputs in the rc path. | Required for per-client ACL/logging and forwarding. | Holds. |
| P/pfsense_dot.py:11–114, settings, XML/text/base64/CA chain, temp file context/error | _dot_setup calls both readers. Port consumes tlsport, cert/key are loaded once, temp files are private and context cleans them up even when load fails. Empty/malformed/missing settings cause DoT-only failure. | Native pfSense TLS path remains needed with the proxy off. | Certificate config interpretation likely parallels pfSense, exact version source unavailable in this review. `_text` and `_decode` share configured refids. | Config-path override has a real caller that supplies the default path. | pfSense settings and encrypted-key refusal required. CA traversal parity assumed pending exact pfSense implementation. | C14. |
| P/pfb_upstream_observer.py:24–99, TYPE_CHECKING binding, lifecycle hooks, raw report and warning | Staged by pfblockerng.sh:404–417, selected in PHP only when forwarding. Unbound invokes init/operate/deinit/inform_super. Existing shipped module supplies actual classification. Socket failure/no listener fail open. | Unbound's original callback retained for toggle-off. | C15. Socket name appears in both processes, with separate deployment locations. | Lifecycle hooks expected by pythonmod; precise mandatory callback shape assumed from local stubs/module and Docker fixture. | Needed because Unbound's response returned to a client has lost the observer signals. Test intentionally pins that distinction. | Holds except C15 work per response. |
| P/unbound_shim.py:27–115, constants, log methods, callback registrar/cache stubs | pfb_unbound.py:1558–1579 registers callbacks and SafeSearch uses store/invalidate. Logging uses real stderr. C07/C11 cover unused parts. | Stub still serves unit tests and static typing. Real Unbound API still exists in toggle-off mode. | C07, C12. Dev stub is a fake and lacks a usable wire reply. | C07/C11. | Unchanged module imports and cache-referral control require successful calls; proxy does not need a cache. | C07/C11. |
| P/unbound_shim.py:121–256, RR types/contents, qinfo, grouping, DnsMsg | Downstream readers are pfb_unbound.py:2692,2722–2763,3529–3559,7259–7283,7537–7549. Out-of-range set returns None for get_o_type. From_message supplies missing-question fallback for ACL REFUSED. C08–C09 list fields without readers. | No obsolete module path. | C12. RR wrapper nesting matches caller ABI. | C08–C09. | Exact grouping feeds CNAME block checks; unused signature storage and other fields lack a read. | C08–C09. |
| P/unbound_shim.py:259–367, DNSMessage/qstate, callbacks | pfb_unbound.py:7299–7670 writes answer/authority/state and calls the cache stubs; observer callback consumes flags/options. _send dispatches reply/servfail with repinfo address. C09–C11 identify unused ABI branches. | Existing Unbound native structs remain in use. | C08–C12. | C09–C11. | Smallest writable state compatible with unchanged module is sufficient. Keep failure isolation so one logging callback does not lose a reply. | C09–C11. |
| P/unbound_shim.py:372–481, export list, module loading, restoration and missing paths | Boot/shutdown use install/uninstall. Install must make same-dir regex rules reachable and use the correct working directory. Single-process harness tests exercise saved prior names and previous imports. | The existing tests/conftest.py injector is still required by other unit suites. | C11–C12, C16. | Restore of preexisting globals is primarily test isolation. | Runtime loader/working directory are needed. General reversible install contract is unneeded by daemon as written, C16. | C16; D03 existing failure. |
| T/conftest.py, frontend_constants.py, frontend_helpers.py | Pytest collects module_dir/booted and mode variants. Tests use actual symlinked code, logged rows, fake table/authoritative, PROXY server and query helpers. Deadline/caps tests use WATCHDOG independently of harness alarm. | Existing tests/conftest.py fixture resets other tests and is still in effect. | C18/C24/C27. LogTail and LogFeed share a condition pattern but different sinks. | — | Distinct real-module, fake upstream, and real Unbound tests have observable purposes. | Holds except reported repeated fixtures. |
| T/dot_helpers.py, hang_guard.py | DoT tests consume certs/XML clients and old TLS config inputs. conftest imports the autouse alarm. | Existing smoke timeout plugin remains installed only in smoke. | C19/C24/C25. | — | Real cert and private-file checks justify openssl test dependency. Alarm and duplicated safeguards C25. | C25. |
| T/test_connection_limits.py, test_hostile.py | Cases assert accepted traffic, cap logs, drop/recovery behavior, stalled client, stale connection, QR and header limits, wrong reply IDs, and exact bounds. | These are new transport contracts. | C21/C24/C26/C27; D06 on fixed wait. | — | Capacity and DoT deadlines are expressly required. Traceback meta-tests and ad hoc complexity harness C25–C26. | C25–C28. |
| T/test_dnswire.py, test_proxyv2.py, test_unbound_shim.py | Hand-built byte expectations check parse/encode/header independently. Shim tests compare symbolic requirements and pure ABI behavior. | Existing stub tests are still needed for the unproxied module. | Type/field introspection drives excess ABI, C07–C13. Literal signature-only case partly overlaps four exact header vectors. | — | Real wire and ABI checks required. Remove tests whose only contract is a dropped unused field. | C07–C13. |
| T/test_dot.py, test_listen_errors.py, test_privilege_drop.py | Check cert config/chain, file scopes, passphrase refusal, good transport after failures, bind/drop/boot order and observable child UID/GID. | Native pfSense cert lifecycle remains tested separately. | C18/C23/C27. | — | Separate low-level failure and process assertions matter where they validate different effects. | Same feature, duplication candidates above. |
| T/test_frontend_e2e.py, test_safesearch.py, test_no_module.py | Check local/forward/replace decisions and learned client identity, DO propagation, no module boot/socket, CLI startup and transport. | Existing module tests cover rule policy, not bytes at a proxy socket. | C18/C21/C22/C24. | — | Mode paths separate at resolve and startup. Shared transport cap and input guards need one behavioral test each. | C01/C21. |
| T/test_upstream_observer.py, test_integration_unbound.py | Real Docker listener consumes PROXY reports, plus in-process cases for malformed/socket/restart/once behavior. Integration independently asserts query log identity and wire response. | Existing upstream-block tests are for the unproxied module and still apply. | C18/C19/C21/C27. | — | Docker Unbound provides a different oracle from the fake. Raw input validation, attribution and cache cases cover distinct effects. | Holds except C01-related direct CLI-only checks. |
| T/test_unbound_clause_shape.py | Config marker test reads PHP's expected fixture. Runtime test asks real Unbound sockets, evidence limited by D02. | Existing PHP test proves emitted literal and is complementary. | C19/C20. | — | Real resolver remap validation serves issue. Its synthetic preamble and literal scraping make source parity assumed. | Within explicit Python test tree. |
| Cross-file build/config entries | `pfb_python.sh` wraps daemon interpreter, `pfblockerng.inc:4061` starts proxy, `pfblockerng.sh:404–417` stages observer, `pyproject.toml:100–127` default pytest picks tests up, OpenSSL and Docker invoked directly by test helpers. | Original module files, templates, callbacks and tests remain required for off mode. No new runtime third-party dependency found. | Shared stub, Docker build and standalone defaults covered above. | Appliance does not call pytest fixture or fake backend. | Tool dependencies are test-only with real integration purposes. | Build/config changes outside the two directories have no available diff. |

Existing comparison points also include the upstream-classification unit suite at `tests/test_upstream_block.py` (C30). Existing comparison points were the shipped `pfb_unbound.py` decision/watcher/observer paths, the existing `stubs/python/unboundmodule.py` and `tests/conftest.py` injector, the existing resolver/module config paths and the smoke harness. Existing relay/decision code stays needed to support toggle-off. The prototype was absent from the allowed checkout. The single-commit snapshot prevents proving which broader files changed or that every superseded pre-change path was deleted.

## Outside my lens

- Concrete behavior discrepancies are listed as D01–D06.

## Not checked

- No test execution, private checkout, appliance, Docker or mutation runs.
- The pre-walk succeeded and was cross-checked against the local search.
- Exact pfSense 2.8.1 certificate-chain implementation could not be retrieved at the attempted public ref. Python OpenSSL callback internals, FreeBSD socket behavior and Unbound's pythonmod hook signatures were not independently checked against versioned external sources.
- Branch entries in the syntax index that lack family evidence are unexamined. The index is lexical, so it cannot resolve arbitrary dynamic access or prove the absence of all equivalent repo utilities.
External source checked for compressed RDATA. [RFC 3597 §4](https://www.rfc-editor.org/rfc/rfc3597#section-4)

## Syntax inventory and consumer index

Each row gives the declaration or branch, its enclosing operation, and representative lexical search results grouped by file. Counts mark omitted occurrences to keep generic symbols readable. For a branch, the lexical results are for the containing operation. Pytest invokes test functions and fixture names directly. For Python protocol dunders, the dispatcher is identified in the family verdict above. A cross-reference can be a comment, value write or unrelated name. Production field reads are confirmed only where the family verdict or candidate cites the consuming code. Unmatched or ambiguous individual reach outside that evidence is unexamined. Test implementation details beneath a collected case inherit its stated need only where its observable checks are established above.

### src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py

| Line | Unit | Name or guard | Owner | Search consumers |
|---|---|---|---|---|
| 15 | binding | `QR` | `<module>` | pfb_dns_proxy.py:252,258; unbound_shim.py:50; frontend_helpers.py:88,120; test_dnswire.py:28; test_frontend_e2e.py:69,72,152,211,222 (+1); test_hostile.py:112,323,350; test_no_module.py:109,116; test_safesearch.py:71,124,127; test_unbound_shim.py:268,289,298; test_upstream_observer.py:35; unboundmodule.py:102 |
| 16 | binding | `AA` | `<module>` | pfb_dns_proxy.py:30,258; pfb_upstream_observer.py:9; unbound_shim.py:50,245; frontend_helpers.py:77,89; test_integration_unbound.py:486,658,668; test_upstream_observer.py:3; pfb_unbound.py:1576,2557,2558,2567,3922 (+1); pfblockerng.inc:12287; unboundmodule.py:103,397 |
| 17 | binding | `TC` | `<module>` | unbound_shim.py:50 |
| 18 | binding | `RD` | `<module>` | pfb_dns_proxy.py:251,252,258,399; unbound_shim.py:50; frontend_helpers.py:41,88,120; test_dnswire.py:28,45; test_dot.py:332; test_frontend_e2e.py:69,72,98,152,209 (+1); test_hostile.py:112,315,350; test_no_module.py:107; test_safesearch.py:124,127,152; test_unbound_shim.py:268; test_upstream_observer.py:35; unboundmodule.py:104 |
| 19 | binding | `RA` | `<module>` | pfb_dns_proxy.py:30,252,258; pfb_upstream_observer.py:9; unbound_shim.py:51; frontend_helpers.py:77,89,120; test_dnswire.py:28; test_frontend_e2e.py:69,72,152,238; test_hostile.py:350; test_integration_unbound.py:285,486,658,668; test_safesearch.py:71,124,127; test_unbound_shim.py:268; test_upstream_observer.py:3,35,211,212; pfb_unbound.py:1576,2556,2567,3922,3933; pfblockerng.inc:12287; unboundmodule.py:99,105,397 |
| 20 | binding | `CD` | `<module>` | pfb_dns_proxy.py:251,252,258; unbound_shim.py:51,249,256 |
| 22 | binding | `CLASS_IN` | `<module>` | dnswire.py:93,380; test_dnswire.py:12; test_safesearch.py:153 |
| 23 | binding | `TYPE_A` | `<module>` | dnswire.py:358; frontend_helpers.py:32; test_connection_limits.py:29; test_dnswire.py:29,45,63,68,112 (+1); test_dot.py:43; test_frontend_e2e.py:37,38,42,75,145 (+4); test_hostile.py:37,322; test_integration_unbound.py:265,266,286,309,326 (+9); test_no_module.py:41,42,142; test_safesearch.py:40,42,43,45,47 (+14); test_unbound_shim.py:269,295 |
| 24 | binding | `TYPE_NS` | `<module>` | dnswire.py:62 |
| 25 | binding | `TYPE_CNAME` | `<module>` | dnswire.py:65,360; pfb_dns_proxy.py:394; test_dnswire.py:65,76,78,124; test_integration_unbound.py:325,475; test_safesearch.py:36,139,223 |
| 26 | binding | `TYPE_SOA` | `<module>` | dnswire.py:66,362; test_dnswire.py:71,80,128; test_frontend_e2e.py:90,122 |
| 27 | binding | `TYPE_PTR` | `<module>` | dnswire.py:70 |
| 28 | binding | `TYPE_MX` | `<module>` | dnswire.py:72; test_dnswire.py:79; test_frontend_e2e.py:88 |
| 29 | binding | `TYPE_TXT` | `<module>` | dnswire.py:361; test_dnswire.py:66,125; test_frontend_e2e.py:129,133; test_hostile.py:315,321; test_no_module.py:48; test_safesearch.py:56,184,187 |
| 30 | binding | `TYPE_AAAA` | `<module>` | dnswire.py:359; test_dnswire.py:52,64,123; test_frontend_e2e.py:80,82,121; test_no_module.py:49; test_safesearch.py:41,44,46,48,50 (+3) |
| 31 | binding | `TYPE_SRV` | `<module>` | test_dnswire.py:91 |
| 32 | binding | `TYPE_OPT` | `<module>` | dnswire.py:125; pfb_dns_proxy.py:246; unbound_shim.py:206,255; frontend_helpers.py:93,94; test_dnswire.py:111; test_frontend_e2e.py:101,159; test_integration_unbound.py:641; test_safesearch.py:154,165 |
| 33 | binding | `TYPE_RRSIG` | `<module>` | unbound_shim.py:210 |
| 35 | binding | `_TYPE_NAMES` | `<module>` | dnswire.py:86 |
| 61 | binding | `_NAME_LAYOUTS` | `<module>` | dnswire.py:243 |
| 75 | binding | `_MAX_NAME` | `<module>` | dnswire.py:184,185,233,234 |
| 76 | binding | `_MAX_LABEL` | `<module>` | dnswire.py:182,183 |
| 77 | binding | `_MAX_HOPS` | `<module>` | dnswire.py:201,224,225 |
| 78 | binding | `_HEADER` | `<module>` | dnswire.py:266,268,269,271,302 |
| 81 | type | `WireError` | `<module>` | dnswire.py:211,217,222,225,229 (+10); pfb_dns_proxy.py:343; test_dnswire.py:9,163,168,173,180 (+7); test_hostile.py:91 |
| 85 | function | `type_str` | `<module>` | pfb_dns_proxy.py:350,362; unbound_shim.py:123,185,219; test_unbound_shim.py:232,245,283; pfb_unbound.py:2738,2742,3533,3535,3540 (+5) |
| 85 | parameter | `rtype` | `type_str` | Bound in this function; direct calls indexed on its declaration |
| 90 | type | `Question` | `<module>` | dnswire.py:109,279; pfb_dns_proxy.py:398; unbound_shim.py:248; frontend_helpers.py:41; test_dnswire.py:9,29,45,52,112; test_hostile.py:315; test_unbound_shim.py:269,289,298; unboundmodule.py:429 |
| 91 | field | `name` | `Question` | dnswire.py:60,77,98,147,148 (+31); pfb_dns_proxy.py:97,142,144,146,350 (+2); pfsense_dot.py:104,105; unbound_shim.py:209,254,444,446,447 (+4); conftest.py:23,24,46,153; dot_helpers.py:29,36; frontend_helpers.py:31,41,76,77,78 (+4); test_connection_limits.py:87,89,293; test_dnswire.py:24,58,104,106,111 (+3); test_dot.py:203,209,232,258,259; test_frontend_e2e.py:55,58,59,90,99 (+4); test_hostile.py:50,61,66,98,325; test_integration_unbound.py:96,163,188,190,196 (+41); test_listen_errors.py:57,66; test_no_module.py:44,45,240; test_privilege_drop.py:62,64,69,70,77 (+13); test_safesearch.py:70,75,106,110,129 (+12); test_unbound_clause_shape.py:42,81,92,95,99 (+6); test_unbound_shim.py:30,49,50,58,59 (+5); test_upstream_observer.py:57,58,73,81,83 (+7); pfb_unbound.py:155,170,171,172,173 (+180); pfblockerng.inc:681,699,723,770,772 (+132); pfblockerng.sh:272,880,1962,2110; unboundmodule.py:80,81,84,88,111 (+6); test_smoke_dns_proxy.py:27,32,33,339,391 (+77); DnsProxyResolverMoveTest.php:148,164,764; pyproject.toml:8,167 |
| 92 | field | `qtype` | `Question` | dnswire.py:277,279,329; pfb_dns_proxy.py:272,275,276,288,350 (+3); pfb_upstream_observer.py:15,87; unbound_shim.py:169,171,185,254; frontend_helpers.py:32,41,119; test_hostile.py:36; test_safesearch.py:110,117,120,123,129 (+4); test_unbound_shim.py:49,50,199; test_upstream_observer.py:74,81,83,116,176 (+3); pfb_unbound.py:1255,3211,7156,7162,7163 (+4); unboundmodule.py:385,425,430,435; test_smoke_dns_proxy.py:432 |
| 93 | field | `qclass` | `Question` | dnswire.py:277,279,329; pfb_dns_proxy.py:354,398; unbound_shim.py:169,172,189,254; test_hostile.py:4,36,259,311; test_safesearch.py:153; test_unbound_shim.py:199; unboundmodule.py:386,425,431,436 |
| 97 | type | `RR` | `<module>` | dnswire.py:4,110,111,112,123 (+6); pfb_dns_proxy.py:245; unbound_shim.py:196,231,237,238,239; frontend_helpers.py:94; test_dnswire.py:9,24,68; test_hostile.py:321,322; test_unbound_shim.py:295; unboundmodule.py:35,77,89,91,385 (+5) |
| 98 | field | `name` | `RR` | dnswire.py:60,77,91,147,148 (+31); pfb_dns_proxy.py:97,142,144,146,350 (+2); pfsense_dot.py:104,105; unbound_shim.py:209,254,444,446,447 (+4); conftest.py:23,24,46,153; dot_helpers.py:29,36; frontend_helpers.py:31,41,76,77,78 (+4); test_connection_limits.py:87,89,293; test_dnswire.py:24,58,104,106,111 (+3); test_dot.py:203,209,232,258,259; test_frontend_e2e.py:55,58,59,90,99 (+4); test_hostile.py:50,61,66,98,325; test_integration_unbound.py:96,163,188,190,196 (+41); test_listen_errors.py:57,66; test_no_module.py:44,45,240; test_privilege_drop.py:62,64,69,70,77 (+13); test_safesearch.py:70,75,106,110,129 (+12); test_unbound_clause_shape.py:42,81,92,95,99 (+6); test_unbound_shim.py:30,49,50,58,59 (+5); test_upstream_observer.py:57,58,73,81,83 (+7); pfb_unbound.py:155,170,171,172,173 (+180); pfblockerng.inc:681,699,723,770,772 (+132); pfblockerng.sh:272,880,1962,2110; unboundmodule.py:80,81,84,88,111 (+6); test_smoke_dns_proxy.py:27,32,33,339,391 (+77); DnsProxyResolverMoveTest.php:148,164,764; pyproject.toml:8,167 |
| 99 | field | `rtype` | `RR` | dnswire.py:85,86,242,243,285 (+6); pfb_dns_proxy.py:246,394; unbound_shim.py:206,210,217,219,220 (+1); frontend_helpers.py:93; test_dnswire.py:19,20,62,71,111 (+3); test_dot.py:258; test_frontend_e2e.py:55,81,90,101,122 (+2); test_integration_unbound.py:247,641; test_no_module.py:142; test_safesearch.py:106,154,165; pfblockerng.inc:20373,20376,21652,21653,21654 |
| 100 | field | `rclass` | `RR` | dnswire.py:285,290,332,371,374 (+1); unbound_shim.py:211,217,220; test_dnswire.py:111,135 |
| 101 | field | `ttl` | `RR` | dnswire.py:285,290,332,367,370 (+4); pfb_dns_proxy.py:247; unbound_shim.py:155,157,208,214,224 (+2); test_dnswire.py:19,20,111,136; test_safesearch.py:165; test_unbound_shim.py:230; pfb_unbound.py:2750,2751,3637,3640,3641 (+2); pfblockerng.inc:19855 |
| 102 | field | `rdata` | `RR` | dnswire.py:4,59,193,194,195 (+9); pfb_dns_proxy.py:398; unbound_shim.py:130,192,193,210,211 (+2); test_dnswire.py:19,20,69,70,82 (+9); test_dot.py:258; test_frontend_e2e.py:55,81,91,131,133; test_hostile.py:46,383; test_integration_unbound.py:247,641; test_listen_errors.py:81; test_no_module.py:142,294,306; test_privilege_drop.py:246; test_safesearch.py:106; test_unbound_shim.py:234,311; test_upstream_observer.py:432; pfb_unbound.py:2819,2828,2833,2837,2838 |
| 106 | type | `Message` | `<module>` | dnswire.py:264,272,299; pfb_dns_proxy.py:245,250,253,256,260 (+5); unbound_shim.py:248; frontend_helpers.py:41,87,97,121; test_connection_limits.py:87; test_dnswire.py:9,26,45,112; test_dot.py:332; test_frontend_e2e.py:54; test_hostile.py:315,323,336,349,352 (+3); test_integration_unbound.py:638; test_safesearch.py:71,100,105; test_unbound_shim.py:266,289,298; pfb_unbound.py:7416,7631; unboundmodule.py:71,154,163,172 |
| 107 | field | `id` | `Message` | dnswire.py:303; pfb_dns_proxy.py:253,260; pfb_upstream_observer.py:47,55,60,66,70 (+3); unbound_shim.py:96; frontend_helpers.py:97,121; test_connection_limits.py:112,207,264,284,373 (+1); test_dnswire.py:51; test_dot.py:97,98,99,100,101 (+6); test_frontend_e2e.py:69,211,233,266,267 (+9); test_hostile.py:112,299,310,312,378 (+4); test_listen_errors.py:101,102; test_no_module.py:47,48,49,101,109 (+3); test_safesearch.py:71,124,233,235,240 (+3); test_unbound_shim.py:27; test_upstream_observer.py:60; pfb_unbound.py:607,1242,1246,1252,1256 (+39); pfblockerng.inc:2435,2440,3012,3017,3018 (+33); unboundmodule.py:124,186,345,355,363 |
| 108 | field | `flags` | `Message` | dnswire.py:116,120,268,272,304; pfb_dns_proxy.py:252,253,258,260,272 (+10); pfb_upstream_observer.py:15,88; unbound_shim.py:155,156,236,244,245 (+3); frontend_helpers.py:88,89,97,120,121; test_dnswire.py:15,16,46,50,51 (+2); test_frontend_e2e.py:69,98,211; test_hostile.py:41,42,112,350,352; test_integration_unbound.py:285,668; test_no_module.py:109; test_safesearch.py:124,152; test_unbound_shim.py:230,262; test_upstream_observer.py:76,83,117,177,212 (+4); pfb_unbound.py:1004,1513,3929,3930,3932 (+5); pfblockerng.inc:415,1176,7046,7093,7100 (+10); unboundmodule.py:48,95,98,245,366 (+14) |
| 109 | field | `questions` | `Message` | dnswire.py:279,305,327; pfb_dns_proxy.py:253,260,346; unbound_shim.py:251; frontend_helpers.py:96,97,115,121; test_dnswire.py:52,97,104,106,204 (+1); test_frontend_e2e.py:74,99,233; test_hostile.py:50,61,352; test_integration_unbound.py:623; test_no_module.py:101; test_safesearch.py:70,71,75,110,129 (+1) |
| 110 | field | `answers` | `Message` | dnswire.py:280,306,330; pfb_dns_proxy.py:401,402; unbound_shim.py:231,256; frontend_constants.py:20; frontend_helpers.py:84,95,96,97,101 (+1); test_connection_limits.py:284; test_dnswire.py:30,53,62,68,69 (+3); test_dot.py:258,342; test_frontend_e2e.py:55,62,81,89,100 (+3); test_hostile.py:98,124,299,325,334 (+2); test_integration_unbound.py:56,162,247,299,499 (+5); test_listen_errors.py:66,81,117,120,168 (+3); test_no_module.py:37,44,142,280,294 (+1); test_privilege_drop.py:246,266; test_safesearch.py:106; test_unbound_shim.py:270,298; test_upstream_observer.py:432; pfb_unbound.py:1772,2276; pfblockerng.inc:10806,16911; test_smoke_dns_proxy.py:4,757,781,928,929 (+1) |
| 111 | field | `authority` | `Message` | dnswire.py:280,307,330,337; pfb_dns_proxy.py:88,260; unbound_shim.py:238,242,243,256,270 (+1); frontend_helpers.py:95,97; test_dnswire.py:36,53,71,116; test_frontend_e2e.py:90,91,122,299; test_unbound_shim.py:241,312; pfb_unbound.py:247,254,258,362,368 (+8); pfblockerng.inc:329,2754,2755,2772,2775 (+12); unboundmodule.py:438,441 |
| 112 | field | `additional` | `Message` | dnswire.py:280,308,330; pfb_dns_proxy.py:88,246,253,259,260 (+1); unbound_shim.py:239,242,243,255,256 (+2); frontend_helpers.py:40,41,93,94,97; test_dnswire.py:53,112,113; test_frontend_e2e.py:101; test_integration_unbound.py:640; test_safesearch.py:154,160,165; test_unbound_shim.py:274,289,291,312; pfb_unbound.py:453; pfblockerng.inc:10720,12806; pfblockerng.sh:82; unboundmodule.py:438,442 |
| 115 | function | `rcode` | `Message` | pfb_dns_proxy.py:250,252,366,368,407 (+6); unbound_shim.py:156,346,353; frontend_helpers.py:80,88; test_connection_limits.py:112,207,264,284,373; test_dnswire.py:51; test_dot.py:287,333; test_frontend_e2e.py:69,89,115,116,117 (+12); test_hostile.py:112,123,175,202,299 (+2); test_integration_unbound.py:285,298,668; test_no_module.py:101,109,317; test_privilege_drop.py:266; test_safesearch.py:124,209,221,245,259; test_unbound_shim.py:127,129,135; pfb_unbound.py:2547,2555,2566,2582,3839 (+7); unboundmodule.py:190; test_smoke_dns_proxy.py:765 |
| 119 | function | `opcode` | `Message` | test_dnswire.py:51; pfb_unbound.py:5269 |
| 123 | function | `make_opt` | `<module>` | pfb_dns_proxy.py:247; frontend_helpers.py:40; test_dnswire.py:110; test_unbound_shim.py:274,289 |
| 123 | parameter | `udp_size` | `make_opt` | Bound in this function; direct calls indexed on its declaration |
| 123 | parameter | `do` | `make_opt` | Bound in this function; direct calls indexed on its declaration |
| 125 | IfExp | `do` | `make_opt` | dnswire.py:123; pfb_dns_proxy.py:247; frontend_helpers.py:40; test_dnswire.py:110; test_unbound_shim.py:274,289 |
| 131 | function | `_label_text` | `<module>` | dnswire.py:144 |
| 131 | parameter | `label` | `_label_text` | Bound in this function; direct calls indexed on its declaration |
| 133 | For | `label` | `_label_text` | dnswire.py:131,144 |
| 134 | If | `octet in (46, 92)` | `_label_text` | dnswire.py:131,144 |
| 136 | If | `33 <= octet <= 126` | `_label_text` | dnswire.py:131,144 |
| 143 | function | `labels_to_text` | `<module>` | dnswire.py:195,279,290 |
| 143 | parameter | `labels` | `labels_to_text` | Bound in this function; direct calls indexed on its declaration |
| 147 | function | `name_to_labels` | `<module>` | dnswire.py:190,314,379; unbound_shim.py:181,276 |
| 147 | parameter | `name` | `name_to_labels` | Bound in this function; direct calls indexed on its declaration |
| 149 | If | `name == '.'` | `name_to_labels` | dnswire.py:147,190,314,379; unbound_shim.py:181,276 |
| 151 | If | `not name` | `name_to_labels` | dnswire.py:147,190,314,379; unbound_shim.py:181,276 |
| 156 | While | `i < len(name)` | `name_to_labels` | dnswire.py:147,190,314,379; unbound_shim.py:181,276 |
| 158 | If | `char == '\\'` | `name_to_labels` | dnswire.py:147,190,314,379; unbound_shim.py:181,276 |
| 160 | If | `i >= len(name)` | `name_to_labels` | dnswire.py:147,190,314,379; unbound_shim.py:181,276 |
| 163 | If | `name[i].isdigit()` | `name_to_labels` | dnswire.py:147,190,314,379; unbound_shim.py:181,276 |
| 164 | If | `len(digits) != 3 or not digits.isdigit() or int(digits) > 255` | `name_to_labels` | dnswire.py:147,190,314,379; unbound_shim.py:181,276 |
| 172 | If | `char == '.'` | `name_to_labels` | dnswire.py:147,190,314,379; unbound_shim.py:181,276 |
| 173 | If | `not current` | `name_to_labels` | dnswire.py:147,190,314,379; unbound_shim.py:181,276 |
| 180 | If | `current` | `name_to_labels` | dnswire.py:147,190,314,379; unbound_shim.py:181,276 |
| 182 | If | `any((len(label) > _MAX_LABEL for label in labels))` | `name_to_labels` | dnswire.py:147,190,314,379; unbound_shim.py:181,276 |
| 184 | If | `sum((len(label) + 1 for label in labels)) + 1 > _MAX_NAME` | `name_to_labels` | dnswire.py:147,190,314,379; unbound_shim.py:181,276 |
| 189 | function | `encode_name` | `<module>` | dnswire.py:354,360; unbound_shim.py:176; test_dnswire.py:102,199,208,213; test_hostile.py:120; test_integration_unbound.py:325,475; test_safesearch.py:36,139,223 |
| 189 | parameter | `name` | `encode_name` | Bound in this function; direct calls indexed on its declaration |
| 193 | function | `name_from_rdata` | `<module>` | pfb_dns_proxy.py:398 |
| 193 | parameter | `rdata` | `name_from_rdata` | Bound in this function; direct calls indexed on its declaration |
| 198 | function | `_read_labels` | `<module>` | dnswire.py:195,250,274,282 |
| 198 | parameter | `data` | `_read_labels` | Bound in this function; direct calls indexed on its declaration |
| 198 | parameter | `pos` | `_read_labels` | Bound in this function; direct calls indexed on its declaration |
| 209 | While | `True` | `_read_labels` | dnswire.py:195,198,250,274,282 |
| 210 | If | `cur >= len(data)` | `_read_labels` | dnswire.py:195,198,250,274,282 |
| 213 | If | `octet == 0` | `_read_labels` | dnswire.py:195,198,250,274,282 |
| 214 | IfExp | `end is not None` | `_read_labels` | dnswire.py:195,198,250,274,282 |
| 215 | If | `octet & 192 == 192` | `_read_labels` | dnswire.py:195,198,250,274,282 |
| 216 | If | `cur + 1 >= len(data)` | `_read_labels` | dnswire.py:195,198,250,274,282 |
| 219 | If | `end is None` | `_read_labels` | dnswire.py:195,198,250,274,282 |
| 221 | If | `target >= cur` | `_read_labels` | dnswire.py:195,198,250,274,282 |
| 224 | If | `hops > _MAX_HOPS` | `_read_labels` | dnswire.py:195,198,250,274,282 |
| 228 | If | `octet & 192` | `_read_labels` | dnswire.py:195,198,250,274,282 |
| 230 | If | `cur + 1 + octet > len(data)` | `_read_labels` | dnswire.py:195,198,250,274,282 |
| 233 | If | `wire_len > _MAX_NAME` | `_read_labels` | dnswire.py:195,198,250,274,282 |
| 242 | function | `_expand_rdata` | `<module>` | dnswire.py:290 |
| 242 | parameter | `data` | `_expand_rdata` | Bound in this function; direct calls indexed on its declaration |
| 242 | parameter | `rtype` | `_expand_rdata` | Bound in this function; direct calls indexed on its declaration |
| 242 | parameter | `start` | `_expand_rdata` | Bound in this function; direct calls indexed on its declaration |
| 242 | parameter | `end` | `_expand_rdata` | Bound in this function; direct calls indexed on its declaration |
| 244 | If | `layout is None` | `_expand_rdata` | dnswire.py:242,290 |
| 248 | For | `layout` | `_expand_rdata` | dnswire.py:242,290 |
| 249 | If | `part is None` | `_expand_rdata` | dnswire.py:242,290 |
| 251 | If | `cur > end` | `_expand_rdata` | dnswire.py:242,290 |
| 255 | If | `cur + part > end` | `_expand_rdata` | dnswire.py:242,290 |
| 259 | If | `cur != end` | `_expand_rdata` | dnswire.py:242,290 |
| 264 | function | `parse` | `<module>` | dnswire.py:239; pfb_dns_proxy.py:328,342,365,401; pfsense_dot.py:66; frontend_helpers.py:114; test_connection_limits.py:92,283,408; test_dnswire.py:50,61,81,91,96 (+16); test_dot.py:258,287,333; test_frontend_e2e.py:68,74,80,88,97 (+18); test_hostile.py:92,97,111,123,124 (+6); test_integration_unbound.py:247,284,298,299,623 (+1); test_listen_errors.py:81; test_no_module.py:86,100,101,108,142 (+3); test_privilege_drop.py:231,263; test_safesearch.py:69,75,102,110,150 (+4); test_unbound_shim.py:26,276,299; test_upstream_observer.py:432; pfb_unbound.py:696,1057,1321,1377,1388 (+43); pfblockerng.inc:459,1518,2752,2807,5281 (+40); pfblockerng.sh:1521; unboundmodule.py:474; pyproject.toml:56 |
| 264 | parameter | `data` | `parse` | Bound in this function; direct calls indexed on its declaration |
| 266 | If | `len(data) < _HEADER.size` | `parse` | dnswire.py:239,264; pfb_dns_proxy.py:328,342,365,401; pfsense_dot.py:66; frontend_helpers.py:114; test_connection_limits.py:92,283,408; test_dnswire.py:50,61,81,91,96 (+16); test_dot.py:258,287,333; test_frontend_e2e.py:68,74,80,88,97 (+18); test_hostile.py:92,97,111,123,124 (+6); test_integration_unbound.py:247,284,298,299,623 (+1); test_listen_errors.py:81; test_no_module.py:86,100,101,108,142 (+3); test_privilege_drop.py:231,263; test_safesearch.py:69,75,102,110,150 (+4); test_unbound_shim.py:26,276,299; test_upstream_observer.py:432; pfb_unbound.py:696,1057,1321,1377,1388 (+43); pfblockerng.inc:459,1518,2752,2807,5281 (+40); pfblockerng.sh:1521; unboundmodule.py:474; pyproject.toml:56 |
| 269 | If | `qdcount * 5 + (ancount + nscount + arcount) * 11 > len(data) - _HEADER.size` | `parse` | dnswire.py:239,264; pfb_dns_proxy.py:328,342,365,401; pfsense_dot.py:66; frontend_helpers.py:114; test_connection_limits.py:92,283,408; test_dnswire.py:50,61,81,91,96 (+16); test_dot.py:258,287,333; test_frontend_e2e.py:68,74,80,88,97 (+18); test_hostile.py:92,97,111,123,124 (+6); test_integration_unbound.py:247,284,298,299,623 (+1); test_listen_errors.py:81; test_no_module.py:86,100,101,108,142 (+3); test_privilege_drop.py:231,263; test_safesearch.py:69,75,102,110,150 (+4); test_unbound_shim.py:26,276,299; test_upstream_observer.py:432; pfb_unbound.py:696,1057,1321,1377,1388 (+43); pfblockerng.inc:459,1518,2752,2807,5281 (+40); pfblockerng.sh:1521; unboundmodule.py:474; pyproject.toml:56 |
| 273 | For | `range(qdcount)` | `parse` | dnswire.py:239,264; pfb_dns_proxy.py:328,342,365,401; pfsense_dot.py:66; frontend_helpers.py:114; test_connection_limits.py:92,283,408; test_dnswire.py:50,61,81,91,96 (+16); test_dot.py:258,287,333; test_frontend_e2e.py:68,74,80,88,97 (+18); test_hostile.py:92,97,111,123,124 (+6); test_integration_unbound.py:247,284,298,299,623 (+1); test_listen_errors.py:81; test_no_module.py:86,100,101,108,142 (+3); test_privilege_drop.py:231,263; test_safesearch.py:69,75,102,110,150 (+4); test_unbound_shim.py:26,276,299; test_upstream_observer.py:432; pfb_unbound.py:696,1057,1321,1377,1388 (+43); pfblockerng.inc:459,1518,2752,2807,5281 (+40); pfblockerng.sh:1521; unboundmodule.py:474; pyproject.toml:56 |
| 275 | If | `pos + 4 > len(data)` | `parse` | dnswire.py:239,264; pfb_dns_proxy.py:328,342,365,401; pfsense_dot.py:66; frontend_helpers.py:114; test_connection_limits.py:92,283,408; test_dnswire.py:50,61,81,91,96 (+16); test_dot.py:258,287,333; test_frontend_e2e.py:68,74,80,88,97 (+18); test_hostile.py:92,97,111,123,124 (+6); test_integration_unbound.py:247,284,298,299,623 (+1); test_listen_errors.py:81; test_no_module.py:86,100,101,108,142 (+3); test_privilege_drop.py:231,263; test_safesearch.py:69,75,102,110,150 (+4); test_unbound_shim.py:26,276,299; test_upstream_observer.py:432; pfb_unbound.py:696,1057,1321,1377,1388 (+43); pfblockerng.inc:459,1518,2752,2807,5281 (+40); pfblockerng.sh:1521; unboundmodule.py:474; pyproject.toml:56 |
| 280 | For | `((message.answers, ancount), (message.authority, nscount), (message.additional, arcount))` | `parse` | dnswire.py:239,264; pfb_dns_proxy.py:328,342,365,401; pfsense_dot.py:66; frontend_helpers.py:114; test_connection_limits.py:92,283,408; test_dnswire.py:50,61,81,91,96 (+16); test_dot.py:258,287,333; test_frontend_e2e.py:68,74,80,88,97 (+18); test_hostile.py:92,97,111,123,124 (+6); test_integration_unbound.py:247,284,298,299,623 (+1); test_listen_errors.py:81; test_no_module.py:86,100,101,108,142 (+3); test_privilege_drop.py:231,263; test_safesearch.py:69,75,102,110,150 (+4); test_unbound_shim.py:26,276,299; test_upstream_observer.py:432; pfb_unbound.py:696,1057,1321,1377,1388 (+43); pfblockerng.inc:459,1518,2752,2807,5281 (+40); pfblockerng.sh:1521; unboundmodule.py:474; pyproject.toml:56 |
| 281 | For | `range(count)` | `parse` | dnswire.py:239,264; pfb_dns_proxy.py:328,342,365,401; pfsense_dot.py:66; frontend_helpers.py:114; test_connection_limits.py:92,283,408; test_dnswire.py:50,61,81,91,96 (+16); test_dot.py:258,287,333; test_frontend_e2e.py:68,74,80,88,97 (+18); test_hostile.py:92,97,111,123,124 (+6); test_integration_unbound.py:247,284,298,299,623 (+1); test_listen_errors.py:81; test_no_module.py:86,100,101,108,142 (+3); test_privilege_drop.py:231,263; test_safesearch.py:69,75,102,110,150 (+4); test_unbound_shim.py:26,276,299; test_upstream_observer.py:432; pfb_unbound.py:696,1057,1321,1377,1388 (+43); pfblockerng.inc:459,1518,2752,2807,5281 (+40); pfblockerng.sh:1521; unboundmodule.py:474; pyproject.toml:56 |
| 283 | If | `pos + 10 > len(data)` | `parse` | dnswire.py:239,264; pfb_dns_proxy.py:328,342,365,401; pfsense_dot.py:66; frontend_helpers.py:114; test_connection_limits.py:92,283,408; test_dnswire.py:50,61,81,91,96 (+16); test_dot.py:258,287,333; test_frontend_e2e.py:68,74,80,88,97 (+18); test_hostile.py:92,97,111,123,124 (+6); test_integration_unbound.py:247,284,298,299,623 (+1); test_listen_errors.py:81; test_no_module.py:86,100,101,108,142 (+3); test_privilege_drop.py:231,263; test_safesearch.py:69,75,102,110,150 (+4); test_unbound_shim.py:26,276,299; test_upstream_observer.py:432; pfb_unbound.py:696,1057,1321,1377,1388 (+43); pfblockerng.inc:459,1518,2752,2807,5281 (+40); pfblockerng.sh:1521; unboundmodule.py:474; pyproject.toml:56 |
| 287 | If | `pos + rdlength > len(data)` | `parse` | dnswire.py:239,264; pfb_dns_proxy.py:328,342,365,401; pfsense_dot.py:66; frontend_helpers.py:114; test_connection_limits.py:92,283,408; test_dnswire.py:50,61,81,91,96 (+16); test_dot.py:258,287,333; test_frontend_e2e.py:68,74,80,88,97 (+18); test_hostile.py:92,97,111,123,124 (+6); test_integration_unbound.py:247,284,298,299,623 (+1); test_listen_errors.py:81; test_no_module.py:86,100,101,108,142 (+3); test_privilege_drop.py:231,263; test_safesearch.py:69,75,102,110,150 (+4); test_unbound_shim.py:26,276,299; test_upstream_observer.py:432; pfb_unbound.py:696,1057,1321,1377,1388 (+43); pfblockerng.inc:459,1518,2752,2807,5281 (+40); pfblockerng.sh:1521; unboundmodule.py:474; pyproject.toml:56 |
| 299 | function | `encode` | `<module>` | dnswire.py:5,169,178,296,341; pfb_dns_proxy.py:253,260,400; pfb_upstream_observer.py:92; frontend_helpers.py:42,91,97,122; test_dnswire.py:38,46,72,112; test_dot.py:332; test_frontend_e2e.py:133,155; test_hostile.py:315,323,351; test_safesearch.py:71; test_unbound_shim.py:276,299; test_upstream_observer.py:180; pfb_unbound.py:172,187,189,196,204 (+7); pfblockerng.inc:6510,11511,22734; test_smoke_dns_proxy.py:275 |
| 299 | parameter | `message` | `encode` | Bound in this function; direct calls indexed on its declaration |
| 313 | function | `put_name` | `encode` | dnswire.py:328,331 |
| 313 | parameter | `name` | `encode.put_name` | Bound in this function; direct calls indexed on its declaration |
| 316 | For | `enumerate(labels)` | `encode.put_name` | dnswire.py:313,328,331 |
| 318 | If | `suffix in seen` | `encode.put_name` | dnswire.py:313,328,331 |
| 321 | If | `len(out) < 16384` | `encode.put_name` | dnswire.py:313,328,331 |
| 327 | For | `message.questions` | `encode` | dnswire.py:5,169,178,296,299 (+1); pfb_dns_proxy.py:253,260,400; pfb_upstream_observer.py:92; frontend_helpers.py:42,91,97,122; test_dnswire.py:38,46,72,112; test_dot.py:332; test_frontend_e2e.py:133,155; test_hostile.py:315,323,351; test_safesearch.py:71; test_unbound_shim.py:276,299; test_upstream_observer.py:180; pfb_unbound.py:172,187,189,196,204 (+7); pfblockerng.inc:6510,11511,22734; test_smoke_dns_proxy.py:275 |
| 330 | For | `(*message.answers, *message.authority, *message.additional)` | `encode` | dnswire.py:5,169,178,296,299 (+1); pfb_dns_proxy.py:253,260,400; pfb_upstream_observer.py:92; frontend_helpers.py:42,91,97,122; test_dnswire.py:38,46,72,112; test_dot.py:332; test_frontend_e2e.py:133,155; test_hostile.py:315,323,351; test_safesearch.py:71; test_unbound_shim.py:276,299; test_upstream_observer.py:180; pfb_unbound.py:172,187,189,196,204 (+7); pfblockerng.inc:6510,11511,22734; test_smoke_dns_proxy.py:275 |
| 340 | function | `_txt_rdata` | `<module>` | dnswire.py:361 |
| 340 | parameter | `rest` | `_txt_rdata` | Bound in this function; direct calls indexed on its declaration |
| 342 | If | `not strings or any((len(s) > 255 for s in strings))` | `_txt_rdata` | dnswire.py:340,361 |
| 347 | function | `_soa_rdata` | `<module>` | dnswire.py:362 |
| 347 | parameter | `rest` | `_soa_rdata` | Bound in this function; direct calls indexed on its declaration |
| 349 | If | `len(fields) != 7` | `_soa_rdata` | dnswire.py:347,362 |
| 352 | If | `any((not 0 <= number <= 4294967295 for number in numbers))` | `_soa_rdata` | dnswire.py:347,362 |
| 357 | binding | `_TEXT_RDATA` | `<module>` | dnswire.py:376,378 |
| 366 | function | `rr_from_text` | `<module>` | unbound_shim.py:278; frontend_helpers.py:95,96,121; test_dnswire.py:31,32,33,34,36 (+2); test_hostile.py:352; test_unbound_shim.py:271,272,296,297 |
| 366 | parameter | `line` | `rr_from_text` | Bound in this function; direct calls indexed on its declaration |
| 369 | If | `len(parts) < 5` | `rr_from_text` | dnswire.py:366; unbound_shim.py:278; frontend_helpers.py:95,96,121; test_dnswire.py:31,32,33,34,36 (+2); test_hostile.py:352; test_unbound_shim.py:271,272,296,297 |
| 372 | If | `not ttl.isdigit() or int(ttl) > 4294967295` | `rr_from_text` | dnswire.py:366; unbound_shim.py:278; frontend_helpers.py:95,96,121; test_dnswire.py:31,32,33,34,36 (+2); test_hostile.py:352; test_unbound_shim.py:271,272,296,297 |
| 374 | If | `rclass.upper() != 'IN'` | `rr_from_text` | dnswire.py:366; unbound_shim.py:278; frontend_helpers.py:95,96,121; test_dnswire.py:31,32,33,34,36 (+2); test_hostile.py:352; test_unbound_shim.py:271,272,296,297 |
| 376 | If | `rtype.upper() not in _TEXT_RDATA` | `rr_from_text` | dnswire.py:366; unbound_shim.py:278; frontend_helpers.py:95,96,121; test_dnswire.py:31,32,33,34,36 (+2); test_hostile.py:352; test_unbound_shim.py:271,272,296,297 |

### src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py

| Line | Unit | Name or guard | Owner | Search consumers |
|---|---|---|---|---|
| 84 | binding | `LOG_DIR` | `<module>` | pfb_dns_proxy.py:105,107; test_frontend_e2e.py:372,379 |
| 85 | binding | `TCP_IDLE_TIMEOUT` | `<module>` | pfb_dns_proxy.py:539,540,546; test_connection_limits.py:247,253; test_hostile.py:210 |
| 86 | binding | `RCODE_FORMERR` | `<module>` | pfb_dns_proxy.py:340,344 |
| 87 | binding | `RCODE_SERVFAIL` | `<module>` | pfb_dns_proxy.py:351,381,410,412 |
| 88 | binding | `MAX_QUERY_RRS` | `<module>` | pfb_dns_proxy.py:339 |
| 89 | binding | `MAX_UDP_INFLIGHT` | `<module>` | pfb_dns_proxy.py:303 |
| 90 | binding | `MAX_TCP_CLIENTS` | `<module>` | pfb_dns_proxy.py:304 |
| 91 | binding | `TLS_HANDSHAKE_TIMEOUT` | `<module>` | pfb_dns_proxy.py:536; test_connection_limits.py:319,357,363 |
| 92 | binding | `OBSERVER_SOCKET` | `<module>` | pfb_dns_proxy.py:747,749; pfb_upstream_observer.py:19; test_integration_unbound.py:170; test_no_module.py:268,316; test_upstream_observer.py:107,129,166,314,419 (+3) |
| 95 | binding | `MAX_REPORT_OPTIONS` | `<module>` | pfb_dns_proxy.py:277; test_upstream_observer.py:264,282 |
| 96 | binding | `MAX_REPORT_OPTION_HEX` | `<module>` | pfb_dns_proxy.py:285; test_upstream_observer.py:263,283 |
| 97 | binding | `MAX_REPORT_QNAME` | `<module>` | pfb_dns_proxy.py:275 |
| 98 | binding | `Forward` | `<module>` | pfb_dns_proxy.py:327,384 |
| 104 | function | `ensure_stderr_sink` | `<module>` | pfb_dns_proxy.py:117; test_frontend_e2e.py:374,380 |
| 107 | If | `not os.access(LOG_DIR, os.W_OK)` | `ensure_stderr_sink` | pfb_dns_proxy.py:104,117; test_frontend_e2e.py:374,380 |
| 111 | binding | `_stderr_before_boot` | `<module>` | pfb_dns_proxy.py:116,118,125,135 |
| 114 | function | `boot` | `<module>` | pfb_dns_proxy.py:18,687,713,717,736 (+1); conftest.py:1,44; test_dot.py:228,235; test_frontend_e2e.py:359,476,485; test_listen_errors.py:46,47,53,62; test_no_module.py:234,245; test_privilege_drop.py:72,75,84,113,125 (+1); test_upstream_observer.py:379,388; pfb_unbound.py:3074,3772,6157,6269; pfblockerng.inc:1348,6235,6765,8383,8660 (+7); pfblockerng.sh:119,386 |
| 114 | parameter | `module_dir` | `boot` | Bound in this function; direct calls indexed on its declaration |
| 120 | Try | `Try` | `boot` | pfb_dns_proxy.py:18,114,687,713,717 (+2); conftest.py:1,44; test_dot.py:228,235; test_frontend_e2e.py:359,476,485; test_listen_errors.py:46,47,53,62; test_no_module.py:234,245; test_privilege_drop.py:72,75,84,113,125 (+1); test_upstream_observer.py:379,388; pfb_unbound.py:3074,3772,6157,6269; pfblockerng.inc:1348,6235,6765,8383,8660 (+7); pfblockerng.sh:119,386 |
| 121 | If | `not module.init_standard(shim.MODULE_ID, shim.module_env())` | `boot` | pfb_dns_proxy.py:18,114,687,713,717 (+2); conftest.py:1,44; test_dot.py:228,235; test_frontend_e2e.py:359,476,485; test_listen_errors.py:46,47,53,62; test_no_module.py:234,245; test_privilege_drop.py:72,75,84,113,125 (+1); test_upstream_observer.py:379,388; pfb_unbound.py:3074,3772,6157,6269; pfblockerng.inc:1348,6235,6765,8383,8660 (+7); pfblockerng.sh:119,386 |
| 123 | ExceptHandler | `BaseException` | `boot` | pfb_dns_proxy.py:18,114,687,713,717 (+2); conftest.py:1,44; test_dot.py:228,235; test_frontend_e2e.py:359,476,485; test_listen_errors.py:46,47,53,62; test_no_module.py:234,245; test_privilege_drop.py:72,75,84,113,125 (+1); test_upstream_observer.py:379,388; pfb_unbound.py:3074,3772,6157,6269; pfblockerng.inc:1348,6235,6765,8383,8660 (+7); pfblockerng.sh:119,386 |
| 130 | function | `shutdown` | `<module>` | pfb_dns_proxy.py:762; conftest.py:50; test_dot.py:335; test_frontend_e2e.py:363,504; pfb_unbound.py:3969; pfblockerng.inc:21027 |
| 130 | parameter | `module` | `shutdown` | Bound in this function; direct calls indexed on its declaration |
| 131 | Try | `Try` | `shutdown` | pfb_dns_proxy.py:130,762; conftest.py:50; test_dot.py:335; test_frontend_e2e.py:363,504; pfb_unbound.py:3969; pfblockerng.inc:21027 |
| 138 | type | `DropError` | `<module>` | pfb_dns_proxy.py:146,157,719,768 |
| 142 | function | `lookup_user` | `<module>` | pfb_dns_proxy.py:723 |
| 142 | parameter | `name` | `lookup_user` | Bound in this function; direct calls indexed on its declaration |
| 143 | Try | `Try` | `lookup_user` | pfb_dns_proxy.py:142,723 |
| 145 | ExceptHandler | `KeyError` | `lookup_user` | pfb_dns_proxy.py:142,723 |
| 149 | function | `drop_privileges` | `<module>` | pfb_dns_proxy.py:735 |
| 149 | parameter | `account` | `drop_privileges` | Bound in this function; direct calls indexed on its declaration |
| 152 | Try | `Try` | `drop_privileges` | pfb_dns_proxy.py:149,735 |
| 156 | ExceptHandler | `OSError` | `drop_privileges` | pfb_dns_proxy.py:149,735 |
| 163 | function | `_unmapped` | `<module>` | pfb_dns_proxy.py:173 |
| 163 | parameter | `host` | `_unmapped` | Bound in this function; direct calls indexed on its declaration |
| 165 | If | `isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None` | `_unmapped` | pfb_dns_proxy.py:163,173 |
| 170 | function | `proxy_endpoints` | `<module>` | pfb_dns_proxy.py:530,578; test_frontend_e2e.py:349 |
| 170 | parameter | `client` | `proxy_endpoints` | Bound in this function; direct calls indexed on its declaration |
| 170 | parameter | `local` | `proxy_endpoints` | Bound in this function; direct calls indexed on its declaration |
| 174 | If | `src.version != dst.version` | `proxy_endpoints` | pfb_dns_proxy.py:170,530,578; test_frontend_e2e.py:349 |
| 175 | IfExp | `src.version == 4` | `proxy_endpoints` | pfb_dns_proxy.py:170,530,578; test_frontend_e2e.py:349 |
| 179 | function | `parse_hostport` | `<module>` | pfb_dns_proxy.py:690,741; test_frontend_e2e.py:385,386,389 |
| 179 | parameter | `value` | `parse_hostport` | Bound in this function; direct calls indexed on its declaration |
| 181 | If | `not sep or not host or (not port.isdigit()) or (not 0 < int(port) < 65536)` | `parse_hostport` | pfb_dns_proxy.py:179,690,741; test_frontend_e2e.py:385,386,389 |
| 189 | type | `Listener` | `<module>` | pfb_dns_proxy.py:204,227,230,233,471 (+2); frontend_helpers.py:45,47; test_connection_limits.py:48,66,70,74,79 (+9); test_smoke_dns_proxy.py:133,156,320,323 |
| 190 | field | `host` | `Listener` | pfb_dns_proxy.py:163,164,180,181,183 (+13); frontend_helpers.py:49,50,59,66; test_frontend_e2e.py:387; test_integration_unbound.py:1,190; test_listen_errors.py:31,106,108,115,122 (+7); test_unbound_clause_shape.py:6,46,47,133; pfb_unbound.py:1756,4329,4591,4593,4595 (+19); pfblockerng.inc:570,742,748,760,785 (+293); pfblockerng.sh:106,242,582,611,1704 (+10); unboundmodule.py:79,86; test_smoke_dns_proxy.py:140,666,668 |
| 191 | field | `tcp` | `Listener` | pfb_dns_proxy.py:85,195,213,214,219 (+5); proxyv2.py:12,19; test_connection_limits.py:73,246; test_dot.py:262; test_frontend_e2e.py:427,428; test_integration_unbound.py:279,280,282,283,294 (+11); test_no_module.py:133,141,144,145,171; test_proxyv2.py:22,26,30,34,40 (+2); test_safesearch.py:276,277,281,282,284 (+1); test_unbound_clause_shape.py:46,48,62,65,67 (+2); pfblockerng.inc:852,877,904,9605,18676 (+2); test_smoke_dns_proxy.py:393,402,403,667,878 (+2) |
| 192 | field | `udp` | `Listener` | pfb_dns_proxy.py:195,204,205,216,230 (+5); frontend_helpers.py:45,50,60,67,194 (+1); test_integration_unbound.py:278,280,282,283,293 (+12); test_no_module.py:132,141,142; test_safesearch.py:273,277,281,282,288; test_unbound_clause_shape.py:46,48,62,66,68 (+3); pfblockerng.inc:852,877,904,18674,18675; test_smoke_dns_proxy.py:667 |
| 194 | function | `close` | `Listener` | pfb_dns_proxy.py:197,222,454,489,491 (+11); pfb_upstream_observer.py:62; dot_helpers.py:112; frontend_helpers.py:53,163,170,200,201 (+6); test_connection_limits.py:96,130,147,167,203 (+9); test_frontend_e2e.py:446; test_hostile.py:170,232,276,292,293 (+1); test_integration_unbound.py:134,194,202,203; test_no_module.py:192,194,217; test_privilege_drop.py:243; test_unbound_clause_shape.py:105; test_upstream_observer.py:69; pfb_unbound.py:739,959,984,1016,1031 (+19); pfblockerng.inc:5396,5488,5500,7437,14075 (+5); pfblockerng.sh:1329,1377,1381,1404,1435 (+1); conftest.py:37 |
| 195 | For | `(self.tcp, self.udp)` | `Listener.close` | pfb_dns_proxy.py:194,197,222,454,489 (+12); pfb_upstream_observer.py:62; dot_helpers.py:112; frontend_helpers.py:53,163,170,200,201 (+6); test_connection_limits.py:96,130,147,167,203 (+9); test_frontend_e2e.py:446; test_hostile.py:170,232,276,292,293 (+1); test_integration_unbound.py:134,194,202,203; test_no_module.py:192,194,217; test_privilege_drop.py:243; test_unbound_clause_shape.py:105; test_upstream_observer.py:69; pfb_unbound.py:739,959,984,1016,1031 (+19); pfblockerng.inc:5396,5488,5500,7437,14075 (+5); pfblockerng.sh:1329,1377,1381,1404,1435 (+1); conftest.py:37 |
| 196 | If | `sock is not None` | `Listener.close` | pfb_dns_proxy.py:194,197,222,454,489 (+12); pfb_upstream_observer.py:62; dot_helpers.py:112; frontend_helpers.py:53,163,170,200,201 (+6); test_connection_limits.py:96,130,147,167,203 (+9); test_frontend_e2e.py:446; test_hostile.py:170,232,276,292,293 (+1); test_integration_unbound.py:134,194,202,203; test_no_module.py:192,194,217; test_privilege_drop.py:243; test_unbound_clause_shape.py:105; test_upstream_observer.py:69; pfb_unbound.py:739,959,984,1016,1031 (+19); pfblockerng.inc:5396,5488,5500,7437,14075 (+5); pfblockerng.sh:1329,1377,1381,1404,1435 (+1); conftest.py:37 |
| 200 | type | `ListenError` | `<module>` | pfb_dns_proxy.py:225,237,719,731,768; frontend_helpers.py:46 |
| 204 | function | `bind` | `<module>` | pfb_dns_proxy.py:219,231,236,447,473; dot_helpers.py:25; frontend_helpers.py:46,50,139; test_hostile.py:315; test_integration_unbound.py:151; test_privilege_drop.py:64,83,108,109,124; test_upstream_observer.py:88,129,346; pfblockerng.inc:469,3149,3151,3163,3174 (+5); DnsProxyResolverMoveTest.php:416,421,512,647 |
| 204 | parameter | `host` | `bind` | Bound in this function; direct calls indexed on its declaration |
| 204 | parameter | `port` | `bind` | Bound in this function; direct calls indexed on its declaration |
| 204 | parameter | `udp` | `bind` | Bound in this function; direct calls indexed on its declaration |
| 210 | IfExp | `':' in host` | `bind` | pfb_dns_proxy.py:204,219,231,236,447 (+1); dot_helpers.py:25; frontend_helpers.py:46,50,139; test_hostile.py:315; test_integration_unbound.py:151; test_privilege_drop.py:64,83,108,109,124; test_upstream_observer.py:88,129,346; pfblockerng.inc:469,3149,3151,3163,3174 (+5); DnsProxyResolverMoveTest.php:416,421,512,647 |
| 212 | Try | `Try` | `bind` | pfb_dns_proxy.py:204,219,231,236,447 (+1); dot_helpers.py:25; frontend_helpers.py:46,50,139; test_hostile.py:315; test_integration_unbound.py:151; test_privilege_drop.py:64,83,108,109,124; test_upstream_observer.py:88,129,346; pfblockerng.inc:469,3149,3151,3163,3174 (+5); DnsProxyResolverMoveTest.php:416,421,512,647 |
| 216 | If | `udp` | `bind` | pfb_dns_proxy.py:204,219,231,236,447 (+1); dot_helpers.py:25; frontend_helpers.py:46,50,139; test_hostile.py:315; test_integration_unbound.py:151; test_privilege_drop.py:64,83,108,109,124; test_upstream_observer.py:88,129,346; pfblockerng.inc:469,3149,3151,3163,3174 (+5); DnsProxyResolverMoveTest.php:416,421,512,647 |
| 220 | ExceptHandler | `BaseException` | `bind` | pfb_dns_proxy.py:204,219,231,236,447 (+1); dot_helpers.py:25; frontend_helpers.py:46,50,139; test_hostile.py:315; test_integration_unbound.py:151; test_privilege_drop.py:64,83,108,109,124; test_upstream_observer.py:88,129,346; pfblockerng.inc:469,3149,3151,3163,3174 (+5); DnsProxyResolverMoveTest.php:416,421,512,647 |
| 221 | For | `opened` | `bind` | pfb_dns_proxy.py:204,219,231,236,447 (+1); dot_helpers.py:25; frontend_helpers.py:46,50,139; test_hostile.py:315; test_integration_unbound.py:151; test_privilege_drop.py:64,83,108,109,124; test_upstream_observer.py:88,129,346; pfblockerng.inc:469,3149,3151,3163,3174 (+5); DnsProxyResolverMoveTest.php:416,421,512,647 |
| 223 | If | `isinstance(exc, OSError)` | `bind` | pfb_dns_proxy.py:204,219,231,236,447 (+1); dot_helpers.py:25; frontend_helpers.py:46,50,139; test_hostile.py:315; test_integration_unbound.py:151; test_privilege_drop.py:64,83,108,109,124; test_upstream_observer.py:88,129,346; pfblockerng.inc:469,3149,3151,3163,3174 (+5); DnsProxyResolverMoveTest.php:416,421,512,647 |
| 224 | IfExp | `exc.errno` | `bind` | pfb_dns_proxy.py:204,219,231,236,447 (+1); dot_helpers.py:25; frontend_helpers.py:46,50,139; test_hostile.py:315; test_integration_unbound.py:151; test_privilege_drop.py:64,83,108,109,124; test_upstream_observer.py:88,129,346; pfblockerng.inc:469,3149,3151,3163,3174 (+5); DnsProxyResolverMoveTest.php:416,421,512,647 |
| 230 | function | `bind_all` | `<module>` | pfb_dns_proxy.py:729,733 |
| 230 | parameter | `listen` | `bind_all` | Bound in this function; direct calls indexed on its declaration |
| 230 | parameter | `port` | `bind_all` | Bound in this function; direct calls indexed on its declaration |
| 230 | parameter | `udp` | `bind_all` | Bound in this function; direct calls indexed on its declaration |
| 234 | For | `listen` | `bind_all` | pfb_dns_proxy.py:230,729,733 |
| 235 | Try | `Try` | `bind_all` | pfb_dns_proxy.py:230,729,733 |
| 237 | ExceptHandler | `ListenError` | `bind_all` | pfb_dns_proxy.py:230,729,733 |
| 245 | function | `_edns_for` | `<module>` | pfb_dns_proxy.py:253,259,399 |
| 245 | parameter | `query` | `_edns_for` | Bound in this function; direct calls indexed on its declaration |
| 247 | IfExp | `opt is None` | `_edns_for` | pfb_dns_proxy.py:245,253,259,399 |
| 250 | function | `_error` | `<module>` | pfb_dns_proxy.py:340,344,351,417 |
| 250 | parameter | `query` | `_error` | Bound in this function; direct calls indexed on its declaration |
| 250 | parameter | `rcode` | `_error` | Bound in this function; direct calls indexed on its declaration |
| 256 | function | `_answer` | `<module>` | pfb_dns_proxy.py:418 |
| 256 | parameter | `query` | `_answer` | Bound in this function; direct calls indexed on its declaration |
| 256 | parameter | `msg` | `_answer` | Bound in this function; direct calls indexed on its declaration |
| 263 | function | `_is_u16` | `<module>` | pfb_dns_proxy.py:275,283 |
| 263 | parameter | `value` | `_is_u16` | Bound in this function; direct calls indexed on its declaration |
| 267 | function | `_upstream_report` | `<module>` | pfb_dns_proxy.py:425 |
| 267 | parameter | `data` | `_upstream_report` | Bound in this function; direct calls indexed on its declaration |
| 270 | Try | `Try` | `_upstream_report` | pfb_dns_proxy.py:267,425 |
| 273 | ExceptHandler | `(ValueError, TypeError, KeyError, RecursionError)` | `_upstream_report` | pfb_dns_proxy.py:267,425 |
| 275 | If | `not (isinstance(qname, str) and 0 < len(qname) <= MAX_REPORT_QNAME and _is_u16(qtype) and _is_u16(flags))` | `_upstream_report` | pfb_dns_proxy.py:267,425 |
| 277 | If | `not (isinstance(client, str) and isinstance(opts, list) and (len(opts) <= MAX_REPORT_OPTIONS))` | `_upstream_report` | pfb_dns_proxy.py:267,425 |
| 279 | If | `client` | `_upstream_report` | pfb_dns_proxy.py:267,425 |
| 282 | For | `opts` | `_upstream_report` | pfb_dns_proxy.py:267,425 |
| 283 | If | `not (isinstance(opt, list) and len(opt) == 2 and _is_u16(opt[0]))` | `_upstream_report` | pfb_dns_proxy.py:267,425 |
| 285 | If | `not (isinstance(opt[1], str) and len(opt[1]) <= MAX_REPORT_OPTION_HEX)` | `_upstream_report` | pfb_dns_proxy.py:267,425 |
| 290 | field write | `qstate.edns_opts_back_in_iter` | `_upstream_report` | pfb_upstream_observer.py:89; unbound_shim.py:334,340,360; test_unbound_shim.py:185,187,188,213; test_upstream_observer.py:82; pfb_unbound.py:3892,3898 |
| 297 | type | `Frontend` | `<module>` | pfb_dns_proxy.py:558,592,741; frontend_helpers.py:58,64; test_connection_limits.py:33,34,53,276,301; test_dot.py:276; test_frontend_e2e.py:50,407,436,459; test_hostile.py:78,154,194,222,282 (+1); test_integration_unbound.py:234,365,395,424; test_no_module.py:54,128,161,178,205; test_safesearch.py:101,270; test_upstream_observer.py:183,184 |
| 298 | function | `__init__` | `Frontend` | pfb_dns_proxy.py:558,592,600,635; unbound_shim.py:155,169,233,260,309 (+1); frontend_constants.py:60,61; frontend_helpers.py:107,135,182,221,236; test_connection_limits.py:36,37,290; test_hostile.py:139,336; test_integration_unbound.py:104,156; test_no_module.py:63; pfb_unbound.py:995,1589,3421,3422,6490; unboundmodule.py:425 |
| 300 | parameter | `module` | `Frontend.__init__` | Bound in this function; direct calls indexed on its declaration |
| 301 | parameter | `upstream` | `Frontend.__init__` | Bound in this function; direct calls indexed on its declaration |
| 302 | parameter | `timeout` | `Frontend.__init__` | Bound in this function; direct calls indexed on its declaration |
| 303 | parameter | `max_udp_inflight` | `Frontend.__init__` | Bound in this function; direct calls indexed on its declaration |
| 304 | parameter | `max_tcp_clients` | `Frontend.__init__` | Bound in this function; direct calls indexed on its declaration |
| 306 | field write | `self.module` | `Frontend.__init__` | pfb_dns_proxy.py:19,22,25,27,33 (+33); pfb_upstream_observer.py:12; unbound_shim.py:4,56,158,320,360 (+7); conftest.py:8,22,44,46,48 (+5); frontend_constants.py:37,58,79; hang_guard.py:5; test_connection_limits.py:196,229,256,276,301 (+4); test_dnswire.py:142; test_dot.py:231,232,233,276; test_frontend_e2e.py:50,62,136,257,259 (+17); test_hostile.py:78,155,194,222,282 (+3); test_integration_unbound.py:74,77,206,208,212 (+7); test_listen_errors.py:47,52,56,57,58 (+1); test_no_module.py:3,37,44,53,54 (+9); test_privilege_drop.py:76,77,78,125,152 (+4); test_safesearch.py:3,4,83,84,101 (+7); test_unbound_shim.py:29,37,38,39,107 (+5); test_upstream_observer.py:6,38,43,51,56 (+22); pfb_unbound.py:48,402,596,670,681 (+31); pfblockerng.inc:886,1349,2493,3555,4108 (+45); pfblockerng.sh:392; pfb_python.sh:8; unboundmodule.py:4,11,115,119,120 (+9); test_smoke_dns_proxy.py:6,20,38,104,112 (+17); pyproject.toml:161,204 |
| 307 | field write | `self.upstream` | `Frontend.__init__` | pfb_dns_proxy.py:30,31,32,35,89 (+21); pfb_upstream_observer.py:2,7,10,14,53 (+3); unbound_shim.py:10,340,359,360; conftest.py:87; frontend_helpers.py:76,104; test_connection_limits.py:3,195,196,201,228 (+4); test_dot.py:238,240,249,251; test_frontend_e2e.py:394,406,407,413,416 (+5); test_hostile.py:4,153,155,168,189 (+10); test_integration_unbound.py:74,164,214,484,486 (+10); test_no_module.py:127,128,134,160,161 (+11); test_privilege_drop.py:90,92; test_safesearch.py:65,269,270,274,275 (+1); test_unbound_shim.py:266,276,289,290,298 (+1); test_upstream_observer.py:1,3,4,79,217 (+4); pfb_unbound.py:1574,1575,2527,2536,2552 (+9); pfblockerng.inc:2967,3146,3149,3176,3220 (+13); unboundmodule.py:99,237,244,245,255 (+2); test_smoke_dns_proxy.py:33,444,518,655,707 (+10); pyproject.toml:120 |
| 308 | field write | `self.timeout` | `Frontend.__init__` | pfb_dns_proxy.py:302,531,580,613,625 (+6); dot_helpers.py:44; frontend_constants.py:69,70,72; frontend_helpers.py:345; test_connection_limits.py:196,229,246,256,261 (+6); test_dot.py:276,336; test_frontend_e2e.py:50,407,436,459; test_hostile.py:78,155,194,222,251 (+2); test_integration_unbound.py:140,143,178,234,365 (+2); test_listen_errors.py:74,223; test_no_module.py:54,128,161,178,205 (+1); test_privilege_drop.py:137,170,236; test_safesearch.py:101,270; test_unbound_clause_shape.py:86; test_upstream_observer.py:184,402; pfb_unbound.py:548,595,992,1022,1026 (+11); pfblockerng.inc:460,522,3433,3438,3453 (+68); pfblockerng.sh:60,65,107,115,1665; test_smoke_dns_proxy.py:72,196,199,203,204 (+11); pyproject.toml:126 |
| 309 | field write | `self.max_udp_inflight` | `Frontend.__init__` | pfb_dns_proxy.py:303,567; test_hostile.py:155; test_no_module.py:205 |
| 310 | field write | `self.max_tcp_clients` | `Frontend.__init__` | pfb_dns_proxy.py:304,511,523; test_connection_limits.py:196,229,256,276,301 (+3); test_no_module.py:178 |
| 311 | field write | `self.udp_inflight` | `Frontend.__init__` | pfb_dns_proxy.py:567,570,572,586,587; test_no_module.py:215 |
| 312 | field write | `self.udp_overloaded` | `Frontend.__init__` | pfb_dns_proxy.py:568,569,588 |
| 313 | field write | `self.tcp_overloaded` | `Frontend.__init__` | pfb_dns_proxy.py:508,509,554 |
| 314 | field write | `self._servers` | `Frontend.__init__` | pfb_dns_proxy.py:480,488 |
| 315 | field write | `self._udp` | `Frontend.__init__` | pfb_dns_proxy.py:483,492; frontend_helpers.py:188,195,199,200 |
| 316 | field write | `self._clients` | `Frontend.__init__` | pfb_dns_proxy.py:490,523,532,552,553; test_connection_limits.py:310 |
| 317 | field write | `self._tasks` | `Frontend.__init__` | pfb_dns_proxy.py:462,466,500 |
| 318 | field write | `self._observer` | `Frontend.__init__` | pfb_dns_proxy.py:456,494,495,496 |
| 319 | field write | `self._malformed_reported` | `Frontend.__init__` | pfb_dns_proxy.py:427,428 |
| 321 | function | `_operate` | `Frontend` | pfb_dns_proxy.py:358,372,404 |
| 321 | parameter | `qstate` | `Frontend._operate` | Bound in this function; direct calls indexed on its declaration |
| 321 | parameter | `event` | `Frontend._operate` | Bound in this function; direct calls indexed on its declaration |
| 327 | function | `resolve` | `Frontend` | pfb_dns_proxy.py:323,543,582; pfb_upstream_observer.py:29; frontend_constants.py:11; test_frontend_e2e.py:51; test_hostile.py:80; test_no_module.py:55; test_safesearch.py:102; test_unbound_clause_shape.py:22; pfb_unbound.py:66,384,2393,2648,5137 (+5); pfblockerng.inc:1983,1984,2069,2525,5663 (+13); pfblockerng.sh:1742; conftest.py:12,25; unboundmodule.py:7 |
| 327 | parameter | `wire` | `Frontend.resolve` | Bound in this function; direct calls indexed on its declaration |
| 327 | parameter | `client_ip` | `Frontend.resolve` | Bound in this function; direct calls indexed on its declaration |
| 327 | parameter | `forward` | `Frontend.resolve` | Bound in this function; direct calls indexed on its declaration |
| 334 | If | `len(wire) < 12 or wire[2] & 128` | `Frontend.resolve` | pfb_dns_proxy.py:323,327,543,582; pfb_upstream_observer.py:29; frontend_constants.py:11; test_frontend_e2e.py:51; test_hostile.py:80; test_no_module.py:55; test_safesearch.py:102; test_unbound_clause_shape.py:22; pfb_unbound.py:66,384,2393,2648,5137 (+5); pfblockerng.inc:1983,1984,2069,2525,5663 (+13); pfblockerng.sh:1742; conftest.py:12,25; unboundmodule.py:7 |
| 337 | If | `flags >> 11 & 15` | `Frontend.resolve` | pfb_dns_proxy.py:323,327,543,582; pfb_upstream_observer.py:29; frontend_constants.py:11; test_frontend_e2e.py:51; test_hostile.py:80; test_no_module.py:55; test_safesearch.py:102; test_unbound_clause_shape.py:22; pfb_unbound.py:66,384,2393,2648,5137 (+5); pfblockerng.inc:1983,1984,2069,2525,5663 (+13); pfblockerng.sh:1742; conftest.py:12,25; unboundmodule.py:7 |
| 339 | If | `qdcount != 1 or ancount + nscount + arcount > MAX_QUERY_RRS` | `Frontend.resolve` | pfb_dns_proxy.py:323,327,543,582; pfb_upstream_observer.py:29; frontend_constants.py:11; test_frontend_e2e.py:51; test_hostile.py:80; test_no_module.py:55; test_safesearch.py:102; test_unbound_clause_shape.py:22; pfb_unbound.py:66,384,2393,2648,5137 (+5); pfblockerng.inc:1983,1984,2069,2525,5663 (+13); pfblockerng.sh:1742; conftest.py:12,25; unboundmodule.py:7 |
| 341 | Try | `Try` | `Frontend.resolve` | pfb_dns_proxy.py:323,327,543,582; pfb_upstream_observer.py:29; frontend_constants.py:11; test_frontend_e2e.py:51; test_hostile.py:80; test_no_module.py:55; test_safesearch.py:102; test_unbound_clause_shape.py:22; pfb_unbound.py:66,384,2393,2648,5137 (+5); pfblockerng.inc:1983,1984,2069,2525,5663 (+13); pfblockerng.sh:1742; conftest.py:12,25; unboundmodule.py:7 |
| 343 | ExceptHandler | `dnswire.WireError` | `Frontend.resolve` | pfb_dns_proxy.py:323,327,543,582; pfb_upstream_observer.py:29; frontend_constants.py:11; test_frontend_e2e.py:51; test_hostile.py:80; test_no_module.py:55; test_safesearch.py:102; test_unbound_clause_shape.py:22; pfb_unbound.py:66,384,2393,2648,5137 (+5); pfblockerng.inc:1983,1984,2069,2525,5663 (+13); pfblockerng.sh:1742; conftest.py:12,25; unboundmodule.py:7 |
| 347 | If | `self.module is None` | `Frontend.resolve` | pfb_dns_proxy.py:323,327,543,582; pfb_upstream_observer.py:29; frontend_constants.py:11; test_frontend_e2e.py:51; test_hostile.py:80; test_no_module.py:55; test_safesearch.py:102; test_unbound_clause_shape.py:22; pfb_unbound.py:66,384,2393,2648,5137 (+5); pfblockerng.inc:1983,1984,2069,2525,5663 (+13); pfblockerng.sh:1742; conftest.py:12,25; unboundmodule.py:7 |
| 349 | If | `reply is None` | `Frontend.resolve` | pfb_dns_proxy.py:323,327,543,582; pfb_upstream_observer.py:29; frontend_constants.py:11; test_frontend_e2e.py:51; test_hostile.py:80; test_no_module.py:55; test_safesearch.py:102; test_unbound_clause_shape.py:22; pfb_unbound.py:66,384,2393,2648,5137 (+5); pfblockerng.inc:1983,1984,2069,2525,5663 (+13); pfblockerng.sh:1742; conftest.py:12,25; unboundmodule.py:7 |
| 357 | Try | `Try` | `Frontend.resolve` | pfb_dns_proxy.py:323,327,543,582; pfb_upstream_observer.py:29; frontend_constants.py:11; test_frontend_e2e.py:51; test_hostile.py:80; test_no_module.py:55; test_safesearch.py:102; test_unbound_clause_shape.py:22; pfb_unbound.py:66,384,2393,2648,5137 (+5); pfblockerng.inc:1983,1984,2069,2525,5663 (+13); pfblockerng.sh:1742; conftest.py:12,25; unboundmodule.py:7 |
| 359 | If | `state == shim.MODULE_WAIT_MODULE` | `Frontend.resolve` | pfb_dns_proxy.py:323,327,543,582; pfb_upstream_observer.py:29; frontend_constants.py:11; test_frontend_e2e.py:51; test_hostile.py:80; test_no_module.py:55; test_safesearch.py:102; test_unbound_clause_shape.py:22; pfb_unbound.py:66,384,2393,2648,5137 (+5); pfblockerng.inc:1983,1984,2069,2525,5663 (+13); pfblockerng.sh:1742; conftest.py:12,25; unboundmodule.py:7 |
| 361 | If | `upstream_reply is None` | `Frontend.resolve` | pfb_dns_proxy.py:323,327,543,582; pfb_upstream_observer.py:29; frontend_constants.py:11; test_frontend_e2e.py:51; test_hostile.py:80; test_no_module.py:55; test_safesearch.py:102; test_unbound_clause_shape.py:22; pfb_unbound.py:66,384,2393,2648,5137 (+5); pfblockerng.inc:1983,1984,2069,2525,5663 (+13); pfblockerng.sh:1742; conftest.py:12,25; unboundmodule.py:7 |
| 368 | IfExp | `reply.rcode not in (shim.RCODE_NOERROR, shim.RCODE_NXDOMAIN)` | `Frontend.resolve` | pfb_dns_proxy.py:323,327,543,582; pfb_upstream_observer.py:29; frontend_constants.py:11; test_frontend_e2e.py:51; test_hostile.py:80; test_no_module.py:55; test_safesearch.py:102; test_unbound_clause_shape.py:22; pfb_unbound.py:66,384,2393,2648,5137 (+5); pfblockerng.inc:1983,1984,2069,2525,5663 (+13); pfblockerng.sh:1742; conftest.py:12,25; unboundmodule.py:7 |
| 369 | field write | `qstate.return_msg` | `Frontend.resolve` | pfb_dns_proxy.py:371,373,381,393,402 (+1); unbound_shim.py:274,284,330; test_unbound_shim.py:212,224,228,229,235 (+5); test_upstream_observer.py:159,162; pfb_unbound.py:2666,2667,2733,2734,2735 (+17); unboundmodule.py:136,295,360,447,450 (+3) |
| 370 | field write | `qstate.return_rcode` | `Frontend.resolve` | pfb_dns_proxy.py:366,373,381,408; unbound_shim.py:331; test_frontend_e2e.py:293; test_unbound_shim.py:212; test_upstream_observer.py:159,162; pfb_unbound.py:3569,3570,7305,7344,7425 (+5); unboundmodule.py:362,420 |
| 373 | If | `qstate.return_msg is unchanged and qstate.return_rcode == base_rcode` | `Frontend.resolve` | pfb_dns_proxy.py:323,327,543,582; pfb_upstream_observer.py:29; frontend_constants.py:11; test_frontend_e2e.py:51; test_hostile.py:80; test_no_module.py:55; test_safesearch.py:102; test_unbound_clause_shape.py:22; pfb_unbound.py:66,384,2393,2648,5137 (+5); pfblockerng.inc:1983,1984,2069,2525,5663 (+13); pfblockerng.sh:1742; conftest.py:12,25; unboundmodule.py:7 |
| 375 | If | `state == shim.MODULE_RESTART_NEXT` | `Frontend.resolve` | pfb_dns_proxy.py:323,327,543,582; pfb_upstream_observer.py:29; frontend_constants.py:11; test_frontend_e2e.py:51; test_hostile.py:80; test_no_module.py:55; test_safesearch.py:102; test_unbound_clause_shape.py:22; pfb_unbound.py:66,384,2393,2648,5137 (+5); pfblockerng.inc:1983,1984,2069,2525,5663 (+13); pfblockerng.sh:1742; conftest.py:12,25; unboundmodule.py:7 |
| 377 | ExceptHandler | `Exception` | `Frontend.resolve` | pfb_dns_proxy.py:323,327,543,582; pfb_upstream_observer.py:29; frontend_constants.py:11; test_frontend_e2e.py:51; test_hostile.py:80; test_no_module.py:55; test_safesearch.py:102; test_unbound_clause_shape.py:22; pfb_unbound.py:66,384,2393,2648,5137 (+5); pfblockerng.inc:1983,1984,2069,2525,5663 (+13); pfblockerng.sh:1742; conftest.py:12,25; unboundmodule.py:7 |
| 380 | If | `state != shim.MODULE_FINISHED` | `Frontend.resolve` | pfb_dns_proxy.py:323,327,543,582; pfb_upstream_observer.py:29; frontend_constants.py:11; test_frontend_e2e.py:51; test_hostile.py:80; test_no_module.py:55; test_safesearch.py:102; test_unbound_clause_shape.py:22; pfb_unbound.py:66,384,2393,2648,5137 (+5); pfblockerng.inc:1983,1984,2069,2525,5663 (+13); pfblockerng.sh:1742; conftest.py:12,25; unboundmodule.py:7 |
| 381 | field write | `qstate.return_msg` | `Frontend.resolve` | pfb_dns_proxy.py:369,371,373,393,402 (+1); unbound_shim.py:274,284,330; test_unbound_shim.py:212,224,228,229,235 (+5); test_upstream_observer.py:159,162; pfb_unbound.py:2666,2667,2733,2734,2735 (+17); unboundmodule.py:136,295,360,447,450 (+3) |
| 381 | field write | `qstate.return_rcode` | `Frontend.resolve` | pfb_dns_proxy.py:366,370,373,408; unbound_shim.py:331; test_frontend_e2e.py:293; test_unbound_shim.py:212; test_upstream_observer.py:159,162; pfb_unbound.py:3569,3570,7305,7344,7425 (+5); unboundmodule.py:362,420 |
| 384 | function | `_chase_cname` | `Frontend` | pfb_dns_proxy.py:376 |
| 384 | parameter | `query` | `Frontend._chase_cname` | Bound in this function; direct calls indexed on its declaration |
| 384 | parameter | `qstate` | `Frontend._chase_cname` | Bound in this function; direct calls indexed on its declaration |
| 384 | parameter | `forward` | `Frontend._chase_cname` | Bound in this function; direct calls indexed on its declaration |
| 394 | If | `planted is None or len(planted.answer) != 1 or planted.answer[0].rtype != dnswire.TYPE_CNAME` | `Frontend._chase_cname` | pfb_dns_proxy.py:376,384 |
| 401 | IfExp | `wire is None` | `Frontend._chase_cname` | pfb_dns_proxy.py:376,384 |
| 402 | field write | `qstate.return_msg` | `Frontend._chase_cname` | pfb_dns_proxy.py:369,371,373,381,393 (+1); unbound_shim.py:274,284,330; test_unbound_shim.py:212,224,228,229,235 (+5); test_upstream_observer.py:159,162; pfb_unbound.py:2666,2667,2733,2734,2735 (+17); unboundmodule.py:136,295,360,447,450 (+3) |
| 406 | function | `_send` | `Frontend` | pfb_dns_proxy.py:382 |
| 406 | parameter | `query` | `Frontend._send` | Bound in this function; direct calls indexed on its declaration |
| 406 | parameter | `qstate` | `Frontend._send` | Bound in this function; direct calls indexed on its declaration |
| 406 | parameter | `relay` | `Frontend._send` | Bound in this function; direct calls indexed on its declaration |
| 409 | If | `msg is None and rcode == shim.RCODE_NOERROR` | `Frontend._send` | pfb_dns_proxy.py:382,406 |
| 412 | IfExp | `rcode == RCODE_SERVFAIL` | `Frontend._send` | pfb_dns_proxy.py:382,406 |
| 414 | If | `relay is not None` | `Frontend._send` | pfb_dns_proxy.py:382,406 |
| 416 | If | `rcode != shim.RCODE_NOERROR or msg is None` | `Frontend._send` | pfb_dns_proxy.py:382,406 |
| 420 | function | `relay_upstream_response` | `Frontend` | pfb_dns_proxy.py:596; pfb_upstream_observer.py:55,80; test_upstream_observer.py:193,211,212,218,223 (+4) |
| 420 | parameter | `data` | `Frontend.relay_upstream_response` | Bound in this function; direct calls indexed on its declaration |
| 424 | Try | `Try` | `Frontend.relay_upstream_response` | pfb_dns_proxy.py:420,596; pfb_upstream_observer.py:55,80; test_upstream_observer.py:193,211,212,218,223 (+4) |
| 426 | ExceptHandler | `ValueError` | `Frontend.relay_upstream_response` | pfb_dns_proxy.py:420,596; pfb_upstream_observer.py:55,80; test_upstream_observer.py:193,211,212,218,223 (+4) |
| 427 | If | `not self._malformed_reported` | `Frontend.relay_upstream_response` | pfb_dns_proxy.py:420,596; pfb_upstream_observer.py:55,80; test_upstream_observer.py:193,211,212,218,223 (+4) |
| 428 | field write | `self._malformed_reported` | `Frontend.relay_upstream_response` | pfb_dns_proxy.py:319,427 |
| 433 | function | `serve_observer` | `Frontend` | pfb_dns_proxy.py:747; test_integration_unbound.py:237; test_upstream_observer.py:314,332,350,366 |
| 433 | parameter | `path` | `Frontend.serve_observer` | Bound in this function; direct calls indexed on its declaration |
| 437 | Try | `Try` | `Frontend.serve_observer` | pfb_dns_proxy.py:433,747; test_integration_unbound.py:237; test_upstream_observer.py:314,332,350,366 |
| 439 | ExceptHandler | `FileNotFoundError` | `Frontend.serve_observer` | pfb_dns_proxy.py:433,747; test_integration_unbound.py:237; test_upstream_observer.py:314,332,350,366 |
| 442 | If | `not stat.S_ISSOCK(mode)` | `Frontend.serve_observer` | pfb_dns_proxy.py:433,747; test_integration_unbound.py:237; test_upstream_observer.py:314,332,350,366 |
| 446 | Try | `Try` | `Frontend.serve_observer` | pfb_dns_proxy.py:433,747; test_integration_unbound.py:237; test_upstream_observer.py:314,332,350,366 |
| 453 | ExceptHandler | `BaseException` | `Frontend.serve_observer` | pfb_dns_proxy.py:433,747; test_integration_unbound.py:237; test_upstream_observer.py:314,332,350,366 |
| 456 | field write | `self._observer` | `Frontend.serve_observer` | pfb_dns_proxy.py:318,494,495,496 |
| 460 | function | `spawn` | `Frontend` | pfb_dns_proxy.py:573; pfblockerng.inc:16015,16346,16361 |
| 460 | parameter | `coro` | `Frontend.spawn` | Bound in this function; direct calls indexed on its declaration |
| 465 | function | `_task_done` | `Frontend` | pfb_dns_proxy.py:463 |
| 465 | parameter | `task` | `Frontend._task_done` | Bound in this function; direct calls indexed on its declaration |
| 467 | If | `not task.cancelled() and task.exception() is not None` | `Frontend._task_done` | pfb_dns_proxy.py:463,465 |
| 470 | function | `serve_listeners` | `Frontend` | pfb_dns_proxy.py:208,743,744; frontend_helpers.py:60,67 |
| 471 | parameter | `listeners` | `Frontend.serve_listeners` | Bound in this function; direct calls indexed on its declaration |
| 471 | parameter | `context` | `Frontend.serve_listeners` | Bound in this function; direct calls indexed on its declaration |
| 477 | IfExp | `context is None` | `Frontend.serve_listeners` | pfb_dns_proxy.py:208,470,743,744; frontend_helpers.py:60,67 |
| 479 | For | `listeners` | `Frontend.serve_listeners` | pfb_dns_proxy.py:208,470,743,744; frontend_helpers.py:60,67 |
| 481 | If | `listener.udp is not None` | `Frontend.serve_listeners` | pfb_dns_proxy.py:208,470,743,744; frontend_helpers.py:60,67 |
| 487 | function | `stop` | `Frontend` | pfb_dns_proxy.py:710,713,754,755,757 (+2); test_connection_limits.py:211,239,267,281,333 (+3); test_dot.py:243,245,253,284; test_frontend_e2e.py:419,449,464,491,493 (+1); test_hostile.py:171,200,235,296,368; test_integration_unbound.py:241,372,402,429; test_listen_errors.py:66,70,72,83; test_no_module.py:137,167,195,218,257 (+2); test_privilege_drop.py:96,98,102; test_safesearch.py:279; test_upstream_observer.py:321,337,356,398,400 (+1); pfb_unbound.py:420,427,435,549,921 (+23); pfblockerng.inc:397,416,1423,1811,3450 (+27); pfblockerng.sh:2483; conftest.py:174,180; test_smoke_dns_proxy.py:374,377 |
| 488 | For | `self._servers` | `Frontend.stop` | pfb_dns_proxy.py:487,710,713,754,755 (+3); test_connection_limits.py:211,239,267,281,333 (+3); test_dot.py:243,245,253,284; test_frontend_e2e.py:419,449,464,491,493 (+1); test_hostile.py:171,200,235,296,368; test_integration_unbound.py:241,372,402,429; test_listen_errors.py:66,70,72,83; test_no_module.py:137,167,195,218,257 (+2); test_privilege_drop.py:96,98,102; test_safesearch.py:279; test_upstream_observer.py:321,337,356,398,400 (+1); pfb_unbound.py:420,427,435,549,921 (+23); pfblockerng.inc:397,416,1423,1811,3450 (+27); pfblockerng.sh:2483; conftest.py:174,180; test_smoke_dns_proxy.py:374,377 |
| 490 | For | `list(self._clients)` | `Frontend.stop` | pfb_dns_proxy.py:487,710,713,754,755 (+3); test_connection_limits.py:211,239,267,281,333 (+3); test_dot.py:243,245,253,284; test_frontend_e2e.py:419,449,464,491,493 (+1); test_hostile.py:171,200,235,296,368; test_integration_unbound.py:241,372,402,429; test_listen_errors.py:66,70,72,83; test_no_module.py:137,167,195,218,257 (+2); test_privilege_drop.py:96,98,102; test_safesearch.py:279; test_upstream_observer.py:321,337,356,398,400 (+1); pfb_unbound.py:420,427,435,549,921 (+23); pfblockerng.inc:397,416,1423,1811,3450 (+27); pfblockerng.sh:2483; conftest.py:174,180; test_smoke_dns_proxy.py:374,377 |
| 492 | For | `self._udp` | `Frontend.stop` | pfb_dns_proxy.py:487,710,713,754,755 (+3); test_connection_limits.py:211,239,267,281,333 (+3); test_dot.py:243,245,253,284; test_frontend_e2e.py:419,449,464,491,493 (+1); test_hostile.py:171,200,235,296,368; test_integration_unbound.py:241,372,402,429; test_listen_errors.py:66,70,72,83; test_no_module.py:137,167,195,218,257 (+2); test_privilege_drop.py:96,98,102; test_safesearch.py:279; test_upstream_observer.py:321,337,356,398,400 (+1); pfb_unbound.py:420,427,435,549,921 (+23); pfblockerng.inc:397,416,1423,1811,3450 (+27); pfblockerng.sh:2483; conftest.py:174,180; test_smoke_dns_proxy.py:374,377 |
| 494 | If | `self._observer is not None` | `Frontend.stop` | pfb_dns_proxy.py:487,710,713,754,755 (+3); test_connection_limits.py:211,239,267,281,333 (+3); test_dot.py:243,245,253,284; test_frontend_e2e.py:419,449,464,491,493 (+1); test_hostile.py:171,200,235,296,368; test_integration_unbound.py:241,372,402,429; test_listen_errors.py:66,70,72,83; test_no_module.py:137,167,195,218,257 (+2); test_privilege_drop.py:96,98,102; test_safesearch.py:279; test_upstream_observer.py:321,337,356,398,400 (+1); pfb_unbound.py:420,427,435,549,921 (+23); pfblockerng.inc:397,416,1423,1811,3450 (+27); pfblockerng.sh:2483; conftest.py:174,180; test_smoke_dns_proxy.py:374,377 |
| 496 | field write | `self._observer` | `Frontend.stop` | pfb_dns_proxy.py:318,456,494,495 |
| 501 | For | `tasks` | `Frontend.stop` | pfb_dns_proxy.py:487,710,713,754,755 (+3); test_connection_limits.py:211,239,267,281,333 (+3); test_dot.py:243,245,253,284; test_frontend_e2e.py:419,449,464,491,493 (+1); test_hostile.py:171,200,235,296,368; test_integration_unbound.py:241,372,402,429; test_listen_errors.py:66,70,72,83; test_no_module.py:137,167,195,218,257 (+2); test_privilege_drop.py:96,98,102; test_safesearch.py:279; test_upstream_observer.py:321,337,356,398,400 (+1); pfb_unbound.py:420,427,435,549,921 (+23); pfblockerng.inc:397,416,1423,1811,3450 (+27); pfblockerng.sh:2483; conftest.py:174,180; test_smoke_dns_proxy.py:374,377 |
| 505 | function | `_turn_away` | `Frontend` | pfb_dns_proxy.py:524 |
| 505 | parameter | `writer` | `Frontend._turn_away` | Bound in this function; direct calls indexed on its declaration |
| 508 | If | `not self.tcp_overloaded` | `Frontend._turn_away` | pfb_dns_proxy.py:505,524 |
| 509 | field write | `self.tcp_overloaded` | `Frontend._turn_away` | pfb_dns_proxy.py:313,508,554 |
| 515 | function | `_tcp_client` | `Frontend` | pfb_dns_proxy.py:477; frontend_helpers.py:192,204; test_connection_limits.py:40,42,306; test_hostile.py:265 |
| 516 | parameter | `reader` | `Frontend._tcp_client` | Bound in this function; direct calls indexed on its declaration |
| 516 | parameter | `writer` | `Frontend._tcp_client` | Bound in this function; direct calls indexed on its declaration |
| 516 | parameter | `context` | `Frontend._tcp_client` | Bound in this function; direct calls indexed on its declaration |
| 523 | If | `len(self._clients) >= self.max_tcp_clients` | `Frontend._tcp_client` | pfb_dns_proxy.py:477,515; frontend_helpers.py:192,204; test_connection_limits.py:40,42,306; test_hostile.py:265 |
| 527 | If | `peer is None or local is None` | `Frontend._tcp_client` | pfb_dns_proxy.py:477,515; frontend_helpers.py:192,204; test_connection_limits.py:40,42,306; test_hostile.py:265 |
| 533 | Try | `Try` | `Frontend._tcp_client` | pfb_dns_proxy.py:477,515; frontend_helpers.py:192,204; test_connection_limits.py:40,42,306; test_hostile.py:265 |
| 535 | If | `context is not None` | `Frontend._tcp_client` | pfb_dns_proxy.py:477,515; frontend_helpers.py:192,204; test_connection_limits.py:40,42,306; test_hostile.py:265 |
| 537 | While | `True` | `Frontend._tcp_client` | pfb_dns_proxy.py:477,515; frontend_helpers.py:192,204; test_connection_limits.py:40,42,306; test_hostile.py:265 |
| 538 | Try | `Try` | `Frontend._tcp_client` | pfb_dns_proxy.py:477,515; frontend_helpers.py:192,204; test_connection_limits.py:40,42,306; test_hostile.py:265 |
| 541 | ExceptHandler | `(asyncio.IncompleteReadError, TimeoutError, OSError)` | `Frontend._tcp_client` | pfb_dns_proxy.py:477,515; frontend_helpers.py:192,204; test_connection_limits.py:40,42,306; test_hostile.py:265 |
| 544 | If | `reply is not None` | `Frontend._tcp_client` | pfb_dns_proxy.py:477,515; frontend_helpers.py:192,204; test_connection_limits.py:40,42,306; test_hostile.py:265 |
| 547 | ExceptHandler | `OSError` | `Frontend._tcp_client` | pfb_dns_proxy.py:477,515; frontend_helpers.py:192,204; test_connection_limits.py:40,42,306; test_hostile.py:265 |
| 553 | If | `not self._clients` | `Frontend._tcp_client` | pfb_dns_proxy.py:477,515; frontend_helpers.py:192,204; test_connection_limits.py:40,42,306; test_hostile.py:265 |
| 554 | field write | `self.tcp_overloaded` | `Frontend._tcp_client` | pfb_dns_proxy.py:313,508,509 |
| 557 | type | `_UdpServer` | `<module>` | pfb_dns_proxy.py:482 |
| 558 | function | `__init__` | `_UdpServer` | pfb_dns_proxy.py:298,592,600,635; unbound_shim.py:155,169,233,260,309 (+1); frontend_constants.py:60,61; frontend_helpers.py:107,135,182,221,236; test_connection_limits.py:36,37,290; test_hostile.py:139,336; test_integration_unbound.py:104,156; test_no_module.py:63; pfb_unbound.py:995,1589,3421,3422,6490; unboundmodule.py:425 |
| 558 | parameter | `frontend` | `_UdpServer.__init__` | Bound in this function; direct calls indexed on its declaration |
| 559 | field write | `self.frontend` | `_UdpServer.__init__` | pfb_dns_proxy.py:558,566,567,568,569 (+16); frontend_helpers.py:58,60,64,67; test_connection_limits.py:53,55,57,116,119 (+37); test_dot.py:276,278,284; test_frontend_e2e.py:50,51,407,408,419 (+6); test_hostile.py:78,80,154,157,171 (+12); test_integration_unbound.py:234,235,237,241,365 (+8); test_no_module.py:54,55,128,129,137 (+10); test_safesearch.py:101,102,270,271,279; test_upstream_observer.py:210,211,212,272,273 (+12) |
| 560 | field write | `self.transport` | `_UdpServer.__init__` | pfb_dns_proxy.py:450,456,482,483,492 (+11); frontend_helpers.py:223,225,226,231,232 (+8); test_connection_limits.py:435; test_hostile.py:159,164,170,338,340 (+3); test_integration_unbound.py:452,454,459,461; test_no_module.py:208,212,213,217; pfb_unbound.py:1117,1362,1366,1702,2260 (+3); pfblockerng.inc:446,15208,22071,22760; test_smoke_dns_proxy.py:666,667 |
| 562 | function | `connection_made` | `_UdpServer` | frontend_helpers.py:225; test_hostile.py:340 |
| 562 | parameter | `transport` | `_UdpServer.connection_made` | Bound in this function; direct calls indexed on its declaration |
| 563 | field write | `self.transport` | `_UdpServer.connection_made` | pfb_dns_proxy.py:450,456,482,483,492 (+11); frontend_helpers.py:223,225,226,231,232 (+8); test_connection_limits.py:435; test_hostile.py:159,164,170,338,340 (+3); test_integration_unbound.py:452,454,459,461; test_no_module.py:208,212,213,217; pfb_unbound.py:1117,1362,1366,1702,2260 (+3); pfblockerng.inc:446,15208,22071,22760; test_smoke_dns_proxy.py:666,667 |
| 565 | function | `datagram_received` | `_UdpServer` | pfb_dns_proxy.py:595,604; frontend_helpers.py:228,239; test_hostile.py:142,343; test_no_module.py:66 |
| 565 | parameter | `data` | `_UdpServer.datagram_received` | Bound in this function; direct calls indexed on its declaration |
| 565 | parameter | `addr` | `_UdpServer.datagram_received` | Bound in this function; direct calls indexed on its declaration |
| 567 | If | `frontend.udp_inflight >= frontend.max_udp_inflight` | `_UdpServer.datagram_received` | pfb_dns_proxy.py:565,595,604; frontend_helpers.py:228,239; test_hostile.py:142,343; test_no_module.py:66 |
| 568 | If | `not frontend.udp_overloaded` | `_UdpServer.datagram_received` | pfb_dns_proxy.py:565,595,604; frontend_helpers.py:228,239; test_hostile.py:142,343; test_no_module.py:66 |
| 575 | function | `_handle` | `_UdpServer` | pfb_dns_proxy.py:573 |
| 575 | parameter | `data` | `_UdpServer._handle` | Bound in this function; direct calls indexed on its declaration |
| 575 | parameter | `addr` | `_UdpServer._handle` | Bound in this function; direct calls indexed on its declaration |
| 577 | Try | `Try` | `_UdpServer._handle` | pfb_dns_proxy.py:573,575 |
| 583 | If | `reply is not None` | `_UdpServer._handle` | pfb_dns_proxy.py:573,575 |
| 587 | If | `self.frontend.udp_inflight == 0` | `_UdpServer._handle` | pfb_dns_proxy.py:573,575 |
| 591 | type | `_ObserverServer` | `<module>` | pfb_dns_proxy.py:451 |
| 592 | function | `__init__` | `_ObserverServer` | pfb_dns_proxy.py:298,558,600,635; unbound_shim.py:155,169,233,260,309 (+1); frontend_constants.py:60,61; frontend_helpers.py:107,135,182,221,236; test_connection_limits.py:36,37,290; test_hostile.py:139,336; test_integration_unbound.py:104,156; test_no_module.py:63; pfb_unbound.py:995,1589,3421,3422,6490; unboundmodule.py:425 |
| 592 | parameter | `frontend` | `_ObserverServer.__init__` | Bound in this function; direct calls indexed on its declaration |
| 593 | field write | `self.frontend` | `_ObserverServer.__init__` | pfb_dns_proxy.py:558,559,566,567,568 (+16); frontend_helpers.py:58,60,64,67; test_connection_limits.py:53,55,57,116,119 (+37); test_dot.py:276,278,284; test_frontend_e2e.py:50,51,407,408,419 (+6); test_hostile.py:78,80,154,157,171 (+12); test_integration_unbound.py:234,235,237,241,365 (+8); test_no_module.py:54,55,128,129,137 (+10); test_safesearch.py:101,102,270,271,279; test_upstream_observer.py:210,211,212,272,273 (+12) |
| 595 | function | `datagram_received` | `_ObserverServer` | pfb_dns_proxy.py:565,604; frontend_helpers.py:228,239; test_hostile.py:142,343; test_no_module.py:66 |
| 595 | parameter | `data` | `_ObserverServer.datagram_received` | Bound in this function; direct calls indexed on its declaration |
| 595 | parameter | `addr` | `_ObserverServer.datagram_received` | Bound in this function; direct calls indexed on its declaration |
| 599 | type | `_ReplyCatcher` | `<module>` | pfb_dns_proxy.py:619 |
| 600 | function | `__init__` | `_ReplyCatcher` | pfb_dns_proxy.py:298,558,592,635; unbound_shim.py:155,169,233,260,309 (+1); frontend_constants.py:60,61; frontend_helpers.py:107,135,182,221,236; test_connection_limits.py:36,37,290; test_hostile.py:139,336; test_integration_unbound.py:104,156; test_no_module.py:63; pfb_unbound.py:995,1589,3421,3422,6490; unboundmodule.py:425 |
| 600 | parameter | `query_id` | `_ReplyCatcher.__init__` | Bound in this function; direct calls indexed on its declaration |
| 600 | parameter | `result` | `_ReplyCatcher.__init__` | Bound in this function; direct calls indexed on its declaration |
| 601 | field write | `self.query_id` | `_ReplyCatcher.__init__` | pfb_dns_proxy.py:600,605 |
| 602 | field write | `self.result` | `_ReplyCatcher.__init__` | pfb_dns_proxy.py:231,600,605,606,609 (+4); frontend_helpers.py:236,237,240,241,249 (+4); test_connection_limits.py:154; test_integration_unbound.py:658; test_listen_errors.py:76,79; test_no_module.py:263,266; test_upstream_observer.py:404,407; pfb_unbound.py:203,204,206,270,2596 (+33); pfblockerng.inc:1864,1867,2096,2102,2116 (+136); pfblockerng.sh:263,521,566,651,681 (+5); unboundmodule.py:285,287,312; test_smoke_dns_proxy.py:204,205,206,207,309 (+9) |
| 604 | function | `datagram_received` | `_ReplyCatcher` | pfb_dns_proxy.py:565,595; frontend_helpers.py:228,239; test_hostile.py:142,343; test_no_module.py:66 |
| 604 | parameter | `data` | `_ReplyCatcher.datagram_received` | Bound in this function; direct calls indexed on its declaration |
| 604 | parameter | `addr` | `_ReplyCatcher.datagram_received` | Bound in this function; direct calls indexed on its declaration |
| 605 | If | `data[:2] == self.query_id and (not self.result.done())` | `_ReplyCatcher.datagram_received` | pfb_dns_proxy.py:565,595,604; frontend_helpers.py:228,239; test_hostile.py:142,343; test_no_module.py:66 |
| 608 | function | `error_received` | `_ReplyCatcher` | No further lexical hit |
| 608 | parameter | `exc` | `_ReplyCatcher.error_received` | Bound in this function; direct calls indexed on its declaration |
| 609 | If | `not self.result.done()` | `_ReplyCatcher.error_received` | pfb_dns_proxy.py:608 |
| 613 | function | `_forward_udp` | `<module>` | pfb_dns_proxy.py:580 |
| 613 | parameter | `upstream` | `_forward_udp` | Bound in this function; direct calls indexed on its declaration |
| 613 | parameter | `header` | `_forward_udp` | Bound in this function; direct calls indexed on its declaration |
| 613 | parameter | `timeout` | `_forward_udp` | Bound in this function; direct calls indexed on its declaration |
| 613 | parameter | `wire` | `_forward_udp` | Bound in this function; direct calls indexed on its declaration |
| 617 | Try | `Try` | `_forward_udp` | pfb_dns_proxy.py:580,613 |
| 621 | ExceptHandler | `OSError` | `_forward_udp` | pfb_dns_proxy.py:580,613 |
| 623 | Try | `Try` | `_forward_udp` | pfb_dns_proxy.py:580,613 |
| 626 | ExceptHandler | `(TimeoutError, OSError)` | `_forward_udp` | pfb_dns_proxy.py:580,613 |
| 632 | type | `_TcpUpstream` | `<module>` | pfb_dns_proxy.py:531 |
| 635 | function | `__init__` | `_TcpUpstream` | pfb_dns_proxy.py:298,558,592,600; unbound_shim.py:155,169,233,260,309 (+1); frontend_constants.py:60,61; frontend_helpers.py:107,135,182,221,236; test_connection_limits.py:36,37,290; test_hostile.py:139,336; test_integration_unbound.py:104,156; test_no_module.py:63; pfb_unbound.py:995,1589,3421,3422,6490; unboundmodule.py:425 |
| 635 | parameter | `upstream` | `_TcpUpstream.__init__` | Bound in this function; direct calls indexed on its declaration |
| 635 | parameter | `header` | `_TcpUpstream.__init__` | Bound in this function; direct calls indexed on its declaration |
| 635 | parameter | `timeout` | `_TcpUpstream.__init__` | Bound in this function; direct calls indexed on its declaration |
| 636 | field write | `self.upstream` | `_TcpUpstream.__init__` | pfb_dns_proxy.py:30,31,32,35,89 (+21); pfb_upstream_observer.py:2,7,10,14,53 (+3); unbound_shim.py:10,340,359,360; conftest.py:87; frontend_helpers.py:76,104; test_connection_limits.py:3,195,196,201,228 (+4); test_dot.py:238,240,249,251; test_frontend_e2e.py:394,406,407,413,416 (+5); test_hostile.py:4,153,155,168,189 (+10); test_integration_unbound.py:74,164,214,484,486 (+10); test_no_module.py:127,128,134,160,161 (+11); test_privilege_drop.py:90,92; test_safesearch.py:65,269,270,274,275 (+1); test_unbound_shim.py:266,276,289,290,298 (+1); test_upstream_observer.py:1,3,4,79,217 (+4); pfb_unbound.py:1574,1575,2527,2536,2552 (+9); pfblockerng.inc:2967,3146,3149,3176,3220 (+13); unboundmodule.py:99,237,244,245,255 (+2); test_smoke_dns_proxy.py:33,444,518,655,707 (+10); pyproject.toml:120 |
| 637 | field write | `self.header` | `_TcpUpstream.__init__` | dnswire.py:267; pfb_dns_proxy.py:4,26,43,171,331 (+10); pfb_upstream_observer.py:15; proxyv2.py:1,12; unbound_shim.py:42,156; frontend_helpers.py:77,174,180,207,208 (+2); test_dnswire.py:227; test_dot.py:262,342; test_frontend_e2e.py:223,427,428; test_hostile.py:3,86,110,334; test_integration_unbound.py:4; test_no_module.py:144,145,171; test_proxyv2.py:1,22,26,30,34 (+5); test_safesearch.py:284,286; test_upstream_observer.py:198; pfb_unbound.py:2556,5660; pfblockerng.inc:245,1795,1842,1856,1920 (+232); pfblockerng.sh:162,489,499,501,502 (+16); unboundmodule.py:97,108,245,396,432 (+1); test_smoke_dns_proxy.py:6,539 |
| 638 | field write | `self.timeout` | `_TcpUpstream.__init__` | pfb_dns_proxy.py:302,308,531,580,613 (+6); dot_helpers.py:44; frontend_constants.py:69,70,72; frontend_helpers.py:345; test_connection_limits.py:196,229,246,256,261 (+6); test_dot.py:276,336; test_frontend_e2e.py:50,407,436,459; test_hostile.py:78,155,194,222,251 (+2); test_integration_unbound.py:140,143,178,234,365 (+2); test_listen_errors.py:74,223; test_no_module.py:54,128,161,178,205 (+1); test_privilege_drop.py:137,170,236; test_safesearch.py:101,270; test_unbound_clause_shape.py:86; test_upstream_observer.py:184,402; pfb_unbound.py:548,595,992,1022,1026 (+11); pfblockerng.inc:460,522,3433,3438,3453 (+68); pfblockerng.sh:60,65,107,115,1665; test_smoke_dns_proxy.py:72,196,199,203,204 (+11); pyproject.toml:126 |
| 639 | field write | `self._reader` | `_TcpUpstream.__init__` | pfb_dns_proxy.py:646,647,653,654,664 |
| 640 | field write | `self._writer` | `_TcpUpstream.__init__` | pfb_dns_proxy.py:644,646,647,650,651 (+4) |
| 642 | function | `__call__` | `_TcpUpstream` | frontend_helpers.py:124; test_safesearch.py:74 |
| 642 | parameter | `wire` | `_TcpUpstream.__call__` | Bound in this function; direct calls indexed on its declaration |
| 643 | For | `range(2)` | `_TcpUpstream.__call__` | pfb_dns_proxy.py:642; frontend_helpers.py:124; test_safesearch.py:74 |
| 645 | Try | `Try` | `_TcpUpstream.__call__` | pfb_dns_proxy.py:642; frontend_helpers.py:124; test_safesearch.py:74 |
| 646 | If | `self._reader is None or self._writer is None` | `_TcpUpstream.__call__` | pfb_dns_proxy.py:642; frontend_helpers.py:124; test_safesearch.py:74 |
| 647 | field write | `self._reader` | `_TcpUpstream.__call__` | pfb_dns_proxy.py:639,646,653,654,664 |
| 647 | field write | `self._writer` | `_TcpUpstream.__call__` | pfb_dns_proxy.py:640,644,646,650,651 (+4) |
| 655 | ExceptHandler | `(OSError, asyncio.IncompleteReadError, TimeoutError)` | `_TcpUpstream.__call__` | pfb_dns_proxy.py:642; frontend_helpers.py:124; test_safesearch.py:74 |
| 657 | If | `not reused` | `_TcpUpstream.__call__` | pfb_dns_proxy.py:642; frontend_helpers.py:124; test_safesearch.py:74 |
| 661 | function | `close` | `_TcpUpstream` | pfb_dns_proxy.py:194,197,222,454,489 (+11); pfb_upstream_observer.py:62; dot_helpers.py:112; frontend_helpers.py:53,163,170,200,201 (+6); test_connection_limits.py:96,130,147,167,203 (+9); test_frontend_e2e.py:446; test_hostile.py:170,232,276,292,293 (+1); test_integration_unbound.py:134,194,202,203; test_no_module.py:192,194,217; test_privilege_drop.py:243; test_unbound_clause_shape.py:105; test_upstream_observer.py:69; pfb_unbound.py:739,959,984,1016,1031 (+19); pfblockerng.inc:5396,5488,5500,7437,14075 (+5); pfblockerng.sh:1329,1377,1381,1404,1435 (+1); conftest.py:37 |
| 662 | If | `self._writer is not None` | `_TcpUpstream.close` | pfb_dns_proxy.py:194,197,222,454,489 (+12); pfb_upstream_observer.py:62; dot_helpers.py:112; frontend_helpers.py:53,163,170,200,201 (+6); test_connection_limits.py:96,130,147,167,203 (+9); test_frontend_e2e.py:446; test_hostile.py:170,232,276,292,293 (+1); test_integration_unbound.py:134,194,202,203; test_no_module.py:192,194,217; test_privilege_drop.py:243; test_unbound_clause_shape.py:105; test_upstream_observer.py:69; pfb_unbound.py:739,959,984,1016,1031 (+19); pfblockerng.inc:5396,5488,5500,7437,14075 (+5); pfblockerng.sh:1329,1377,1381,1404,1435 (+1); conftest.py:37 |
| 664 | field write | `self._reader` | `_TcpUpstream.close` | pfb_dns_proxy.py:639,646,647,653,654 |
| 664 | field write | `self._writer` | `_TcpUpstream.close` | pfb_dns_proxy.py:640,644,646,647,650 (+4) |
| 670 | function | `parse_args` | `<module>` | pfb_dns_proxy.py:688,767; test_dot.py:239,294,296; test_frontend_e2e.py:393,395,486; test_listen_errors.py:67; test_no_module.py:227,228,255; test_privilege_drop.py:40,41,91; test_upstream_observer.py:393 |
| 670 | parameter | `argv` | `parse_args` | Bound in this function; direct calls indexed on its declaration |
| 672 | CLI option | `--listen` | `parse_args` | pfb_dns_proxy.py:7,9,37,42; test_dot.py:240,309; test_frontend_e2e.py:395,487; test_integration_unbound.py:440; test_listen_errors.py:115,129,147,166,190 (+2); test_no_module.py:255,312; test_privilege_drop.py:92,126,133,153,212 (+1); test_upstream_observer.py:394; pfblockerng.inc:4038 |
| 673 | CLI option | `--port` | `parse_args` | pfb_dns_proxy.py:7,10; test_dot.py:240,309; test_frontend_e2e.py:395,487; test_integration_unbound.py:440; test_listen_errors.py:115,129,147,166,190 (+2); test_no_module.py:255,312; test_privilege_drop.py:92,126,134,153,212 (+1); test_upstream_observer.py:394; pfblockerng.inc:4061 |
| 674 | CLI option | `--upstream` | `parse_args` | pfb_dns_proxy.py:7,11; test_dot.py:240; test_frontend_e2e.py:487; test_integration_unbound.py:440; test_listen_errors.py:67; test_no_module.py:312; test_privilege_drop.py:92,213,260; test_upstream_observer.py:394; pfblockerng.inc:4061; test_smoke_dns_proxy.py:694 |
| 675 | CLI option | `--module-dir` | `parse_args` | pfb_dns_proxy.py:7,12,25,33,93 (+2); test_dot.py:241,309; test_frontend_e2e.py:487; test_integration_unbound.py:441; test_listen_errors.py:115,129,147,166,190 (+1); test_no_module.py:292,305,313; test_privilege_drop.py:93,134,213,261; test_upstream_observer.py:394; pfblockerng.inc:4061 |
| 678 | CLI option | `--timeout` | `parse_args` | pfb_dns_proxy.py:15; pfblockerng.inc:16016,16042,16347 |
| 679 | CLI option | `--dot` | `parse_args` | pfb_dns_proxy.py:16,41,43; pfsense_dot.py:5; test_dot.py:127,241,296,308; test_listen_errors.py:149,168,192; test_privilege_drop.py:93; pfblockerng.inc:4040; test_smoke_dns_proxy.py:682,694 |
| 680 | CLI option | `--pfsense-config` | `parse_args` | pfb_dns_proxy.py:17,681; test_dot.py:241,296,308; test_listen_errors.py:149,168,192; test_privilege_drop.py:93; pfblockerng.inc:4040 |
| 686 | CLI option | `--user` | `parse_args` | pfb_dns_proxy.py:19,21,28; test_privilege_drop.py:1,41,93,126,133 (+3); pfblockerng.inc:4061 |
| 687 | CLI option | `--no-module` | `parse_args` | pfb_dns_proxy.py:18,25; test_integration_unbound.py:383,440; test_no_module.py:1,228,280,305,312; test_privilege_drop.py:94,260 |
| 689 | Try | `Try` | `parse_args` | pfb_dns_proxy.py:670,688,767; test_dot.py:239,294,296; test_frontend_e2e.py:393,395,486; test_listen_errors.py:67; test_no_module.py:227,228,255; test_privilege_drop.py:40,41,91; test_upstream_observer.py:393 |
| 691 | ExceptHandler | `ValueError` | `parse_args` | pfb_dns_proxy.py:670,688,767; test_dot.py:239,294,296; test_frontend_e2e.py:393,395,486; test_listen_errors.py:67; test_no_module.py:227,228,255; test_privilege_drop.py:40,41,91; test_upstream_observer.py:393 |
| 696 | function | `_dot_setup` | `<module>` | pfb_dns_proxy.py:724 |
| 696 | parameter | `config_path` | `_dot_setup` | Bound in this function; direct calls indexed on its declaration |
| 699 | Try | `Try` | `_dot_setup` | pfb_dns_proxy.py:696,724 |
| 702 | ExceptHandler | `pfsense_dot.DotConfigError` | `_dot_setup` | pfb_dns_proxy.py:696,724 |
| 707 | function | `serve` | `<module>` | pfb_dns_proxy.py:9,16,45,672,679 (+2); test_dot.py:245; test_frontend_e2e.py:493,503; test_listen_errors.py:66,72,76,78; test_no_module.py:250,259,263,265; test_privilege_drop.py:98,228; test_upstream_observer.py:373,392,400,406; pfb_unbound.py:3199; pfblockerng.inc:1693,12377,22661 |
| 708 | parameter | `args` | `serve` | Bound in this function; direct calls indexed on its declaration |
| 710 | parameter | `stop` | `serve` | Bound in this function; direct calls indexed on its declaration |
| 711 | parameter | `on_ready` | `serve` | Bound in this function; direct calls indexed on its declaration |
| 723 | IfExp | `args.user is not None` | `serve` | pfb_dns_proxy.py:9,16,45,672,679 (+3); test_dot.py:245; test_frontend_e2e.py:493,503; test_listen_errors.py:66,72,76,78; test_no_module.py:250,259,263,265; test_privilege_drop.py:98,228; test_upstream_observer.py:373,392,400,406; pfb_unbound.py:3199; pfblockerng.inc:1693,12377,22661 |
| 724 | IfExp | `args.dot` | `serve` | pfb_dns_proxy.py:9,16,45,672,679 (+3); test_dot.py:245; test_frontend_e2e.py:493,503; test_listen_errors.py:66,72,76,78; test_no_module.py:250,259,263,265; test_privilege_drop.py:98,228; test_upstream_observer.py:373,392,400,406; pfb_unbound.py:3199; pfblockerng.inc:1693,12377,22661 |
| 728 | Try | `Try` | `serve` | pfb_dns_proxy.py:9,16,45,672,679 (+3); test_dot.py:245; test_frontend_e2e.py:493,503; test_listen_errors.py:66,72,76,78; test_no_module.py:250,259,263,265; test_privilege_drop.py:98,228; test_upstream_observer.py:373,392,400,406; pfb_unbound.py:3199; pfblockerng.inc:1693,12377,22661 |
| 730 | If | `not listeners` | `serve` | pfb_dns_proxy.py:9,16,45,672,679 (+3); test_dot.py:245; test_frontend_e2e.py:493,503; test_listen_errors.py:66,72,76,78; test_no_module.py:250,259,263,265; test_privilege_drop.py:98,228; test_upstream_observer.py:373,392,400,406; pfb_unbound.py:3199; pfblockerng.inc:1693,12377,22661 |
| 732 | If | `dot is not None` | `serve` | pfb_dns_proxy.py:9,16,45,672,679 (+3); test_dot.py:245; test_frontend_e2e.py:493,503; test_listen_errors.py:66,72,76,78; test_no_module.py:250,259,263,265; test_privilege_drop.py:98,228; test_upstream_observer.py:373,392,400,406; pfb_unbound.py:3199; pfblockerng.inc:1693,12377,22661 |
| 734 | If | `account is not None` | `serve` | pfb_dns_proxy.py:9,16,45,672,679 (+3); test_dot.py:245; test_frontend_e2e.py:493,503; test_listen_errors.py:66,72,76,78; test_no_module.py:250,259,263,265; test_privilege_drop.py:98,228; test_upstream_observer.py:373,392,400,406; pfb_unbound.py:3199; pfblockerng.inc:1693,12377,22661 |
| 736 | IfExp | `args.no_module` | `serve` | pfb_dns_proxy.py:9,16,45,672,679 (+3); test_dot.py:245; test_frontend_e2e.py:493,503; test_listen_errors.py:66,72,76,78; test_no_module.py:250,259,263,265; test_privilege_drop.py:98,228; test_upstream_observer.py:373,392,400,406; pfb_unbound.py:3199; pfblockerng.inc:1693,12377,22661 |
| 737 | ExceptHandler | `BaseException` | `serve` | pfb_dns_proxy.py:9,16,45,672,679 (+3); test_dot.py:245; test_frontend_e2e.py:493,503; test_listen_errors.py:66,72,76,78; test_no_module.py:250,259,263,265; test_privilege_drop.py:98,228; test_upstream_observer.py:373,392,400,406; pfb_unbound.py:3199; pfblockerng.inc:1693,12377,22661 |
| 738 | For | `(*listeners, *dot_listeners)` | `serve` | pfb_dns_proxy.py:9,16,45,672,679 (+3); test_dot.py:245; test_frontend_e2e.py:493,503; test_listen_errors.py:66,72,76,78; test_no_module.py:250,259,263,265; test_privilege_drop.py:98,228; test_upstream_observer.py:373,392,400,406; pfb_unbound.py:3199; pfblockerng.inc:1693,12377,22661 |
| 742 | Try | `Try` | `serve` | pfb_dns_proxy.py:9,16,45,672,679 (+3); test_dot.py:245; test_frontend_e2e.py:493,503; test_listen_errors.py:66,72,76,78; test_no_module.py:250,259,263,265; test_privilege_drop.py:98,228; test_upstream_observer.py:373,392,400,406; pfb_unbound.py:3199; pfblockerng.inc:1693,12377,22661 |
| 745 | If | `module is not None` | `serve` | pfb_dns_proxy.py:9,16,45,672,679 (+3); test_dot.py:245; test_frontend_e2e.py:493,503; test_listen_errors.py:66,72,76,78; test_no_module.py:250,259,263,265; test_privilege_drop.py:98,228; test_upstream_observer.py:373,392,400,406; pfb_unbound.py:3199; pfblockerng.inc:1693,12377,22661 |
| 746 | Try | `Try` | `serve` | pfb_dns_proxy.py:9,16,45,672,679 (+3); test_dot.py:245; test_frontend_e2e.py:493,503; test_listen_errors.py:66,72,76,78; test_no_module.py:250,259,263,265; test_privilege_drop.py:98,228; test_upstream_observer.py:373,392,400,406; pfb_unbound.py:3199; pfblockerng.inc:1693,12377,22661 |
| 748 | ExceptHandler | `OSError` | `serve` | pfb_dns_proxy.py:9,16,45,672,679 (+3); test_dot.py:245; test_frontend_e2e.py:493,503; test_listen_errors.py:66,72,76,78; test_no_module.py:250,259,263,265; test_privilege_drop.py:98,228; test_upstream_observer.py:373,392,400,406; pfb_unbound.py:3199; pfblockerng.inc:1693,12377,22661 |
| 752 | If | `on_ready is not None` | `serve` | pfb_dns_proxy.py:9,16,45,672,679 (+3); test_dot.py:245; test_frontend_e2e.py:493,503; test_listen_errors.py:66,72,76,78; test_no_module.py:250,259,263,265; test_privilege_drop.py:98,228; test_upstream_observer.py:373,392,400,406; pfb_unbound.py:3199; pfblockerng.inc:1693,12377,22661 |
| 754 | If | `stop is None` | `serve` | pfb_dns_proxy.py:9,16,45,672,679 (+3); test_dot.py:245; test_frontend_e2e.py:493,503; test_listen_errors.py:66,72,76,78; test_no_module.py:250,259,263,265; test_privilege_drop.py:98,228; test_upstream_observer.py:373,392,400,406; pfb_unbound.py:3199; pfblockerng.inc:1693,12377,22661 |
| 756 | For | `(signal.SIGINT, signal.SIGTERM)` | `serve` | pfb_dns_proxy.py:9,16,45,672,679 (+3); test_dot.py:245; test_frontend_e2e.py:493,503; test_listen_errors.py:66,72,76,78; test_no_module.py:250,259,263,265; test_privilege_drop.py:98,228; test_upstream_observer.py:373,392,400,406; pfb_unbound.py:3199; pfblockerng.inc:1693,12377,22661 |
| 761 | If | `module is not None` | `serve` | pfb_dns_proxy.py:9,16,45,672,679 (+3); test_dot.py:245; test_frontend_e2e.py:493,503; test_listen_errors.py:66,72,76,78; test_no_module.py:250,259,263,265; test_privilege_drop.py:98,228; test_upstream_observer.py:373,392,400,406; pfb_unbound.py:3199; pfblockerng.inc:1693,12377,22661 |
| 765 | function | `main` | `<module>` | pfb_dns_proxy.py:775; test_integration_unbound.py:233,243,364,374,394 (+3); test_listen_errors.py:206; test_privilege_drop.py:126,153; pfb_unbound.py:3035; pfblockerng.inc:278,5521,5529,5585,9570 (+4) |
| 765 | parameter | `argv` | `main` | Bound in this function; direct calls indexed on its declaration |
| 766 | Try | `Try` | `main` | pfb_dns_proxy.py:765,775; test_integration_unbound.py:233,243,364,374,394 (+3); test_listen_errors.py:206; test_privilege_drop.py:126,153; pfb_unbound.py:3035; pfblockerng.inc:278,5521,5529,5585,9570 (+4) |
| 768 | ExceptHandler | `(DropError, ListenError)` | `main` | pfb_dns_proxy.py:765,775; test_integration_unbound.py:233,243,364,374,394 (+3); test_listen_errors.py:206; test_privilege_drop.py:126,153; pfb_unbound.py:3035; pfblockerng.inc:278,5521,5529,5585,9570 (+4) |
| 774 | If | `__name__ == '__main__'` | `<module>` | See enclosing operation |

### src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py

| Line | Unit | Name or guard | Owner | Search consumers |
|---|---|---|---|---|
| 28 | If | `TYPE_CHECKING` | `<module>` | See enclosing operation |
| 41 | binding | `SOCKET` | `<module>` | pfb_dns_proxy.py:93; pfb_upstream_observer.py:14,18,92; test_upstream_observer.py:166 |
| 43 | binding | `_sock` | `<module>` | pfb_upstream_observer.py:48,50,51,61,62 (+2); test_upstream_observer.py:67 |
| 44 | binding | `_warned` | `<module>` | pfb_upstream_observer.py:81,96,97 |
| 47 | function | `init_standard` | `<module>` | pfb_dns_proxy.py:105,115,118,121,122 (+1); unbound_shim.py:79; conftest.py:42,55,67,80,123 (+1); test_frontend_e2e.py:370,379; test_listen_errors.py:61; test_no_module.py:244; test_privilege_drop.py:3,233; test_upstream_observer.py:97,106,130,139,316 (+1); pfb_unbound.py:383,403,408,422,430 (+14) |
| 47 | parameter | `id` | `init_standard` | Bound in this function; direct calls indexed on its declaration |
| 47 | parameter | `env` | `init_standard` | Bound in this function; direct calls indexed on its declaration |
| 49 | Try | `Try` | `init_standard` | pfb_dns_proxy.py:105,115,118,121,122 (+1); pfb_upstream_observer.py:47; unbound_shim.py:79; conftest.py:42,55,67,80,123 (+1); test_frontend_e2e.py:370,379; test_listen_errors.py:61; test_no_module.py:244; test_privilege_drop.py:3,233; test_upstream_observer.py:97,106,130,139,316 (+1); pfb_unbound.py:383,403,408,422,430 (+14) |
| 52 | ExceptHandler | `OSError` | `init_standard` | pfb_dns_proxy.py:105,115,118,121,122 (+1); pfb_upstream_observer.py:47; unbound_shim.py:79; conftest.py:42,55,67,80,123 (+1); test_frontend_e2e.py:370,379; test_listen_errors.py:61; test_no_module.py:244; test_privilege_drop.py:3,233; test_upstream_observer.py:97,106,130,139,316 (+1); pfb_unbound.py:383,403,408,422,430 (+14) |
| 55 | If | `not register_inplace_cb_query_response(relay_upstream_response, env, id)` | `init_standard` | pfb_dns_proxy.py:105,115,118,121,122 (+1); pfb_upstream_observer.py:47; unbound_shim.py:79; conftest.py:42,55,67,80,123 (+1); test_frontend_e2e.py:370,379; test_listen_errors.py:61; test_no_module.py:244; test_privilege_drop.py:3,233; test_upstream_observer.py:97,106,130,139,316 (+1); pfb_unbound.py:383,403,408,422,430 (+14) |
| 60 | function | `deinit` | `<module>` | pfb_dns_proxy.py:132; pfb_unbound.py:423,430,438,972,3948 (+1) |
| 60 | parameter | `id` | `deinit` | Bound in this function; direct calls indexed on its declaration |
| 61 | If | `_sock is not None` | `deinit` | pfb_dns_proxy.py:132; pfb_upstream_observer.py:60; pfb_unbound.py:423,430,438,972,3948 (+1) |
| 66 | function | `inform_super` | `<module>` | pfb_unbound.py:4033 |
| 66 | parameter | `id` | `inform_super` | Bound in this function; direct calls indexed on its declaration |
| 66 | parameter | `qstate` | `inform_super` | Bound in this function; direct calls indexed on its declaration |
| 66 | parameter | `superqstate` | `inform_super` | Bound in this function; direct calls indexed on its declaration |
| 66 | parameter | `qdata` | `inform_super` | Bound in this function; direct calls indexed on its declaration |
| 70 | function | `operate` | `<module>` | pfb_dns_proxy.py:324; test_frontend_e2e.py:259,270,281,288,297 (+1); test_hostile.py:308,314; test_safesearch.py:243,257; test_upstream_observer.py:160; pfb_unbound.py:404,1211,2188,2373,3083 (+22); pfblockerng.sh:1957; conftest.py:151; unboundmodule.py:114,124,346,355,365 (+2) |
| 70 | parameter | `id` | `operate` | Bound in this function; direct calls indexed on its declaration |
| 70 | parameter | `event` | `operate` | Bound in this function; direct calls indexed on its declaration |
| 70 | parameter | `qstate` | `operate` | Bound in this function; direct calls indexed on its declaration |
| 70 | parameter | `qdata` | `operate` | Bound in this function; direct calls indexed on its declaration |
| 71 | If | `event == MODULE_EVENT_NEW or event == MODULE_EVENT_PASS` | `operate` | pfb_dns_proxy.py:324; pfb_upstream_observer.py:70; test_frontend_e2e.py:259,270,281,288,297 (+1); test_hostile.py:308,314; test_safesearch.py:243,257; test_upstream_observer.py:160; pfb_unbound.py:404,1211,2188,2373,3083 (+22); pfblockerng.sh:1957; conftest.py:151; unboundmodule.py:114,124,346,355,365 (+2) |
| 73 | If | `event == MODULE_EVENT_MODDONE` | `operate` | pfb_dns_proxy.py:324; pfb_upstream_observer.py:70; test_frontend_e2e.py:259,270,281,288,297 (+1); test_hostile.py:308,314; test_safesearch.py:243,257; test_upstream_observer.py:160; pfb_unbound.py:404,1211,2188,2373,3083 (+22); pfblockerng.sh:1957; conftest.py:151; unboundmodule.py:114,124,346,355,365 (+2) |
| 80 | function | `relay_upstream_response` | `<module>` | pfb_dns_proxy.py:420,596; pfb_upstream_observer.py:55; test_upstream_observer.py:193,211,212,218,223 (+4) |
| 80 | parameter | `qstate` | `relay_upstream_response` | Bound in this function; direct calls indexed on its declaration |
| 80 | parameter | `response` | `relay_upstream_response` | Bound in this function; direct calls indexed on its declaration |
| 80 | parameter | `kwargs` | `relay_upstream_response` | Bound in this function; direct calls indexed on its declaration |
| 82 | Try | `Try` | `relay_upstream_response` | pfb_dns_proxy.py:420,596; pfb_upstream_observer.py:55,80; test_upstream_observer.py:193,211,212,218,223 (+4) |
| 85 | IfExp | `reply_list is not None` | `relay_upstream_response` | pfb_dns_proxy.py:420,596; pfb_upstream_observer.py:55,80; test_upstream_observer.py:193,211,212,218,223 (+4) |
| 91 | If | `_sock is not None` | `relay_upstream_response` | pfb_dns_proxy.py:420,596; pfb_upstream_observer.py:55,80; test_upstream_observer.py:193,211,212,218,223 (+4) |
| 93 | ExceptHandler | `OSError` | `relay_upstream_response` | pfb_dns_proxy.py:420,596; pfb_upstream_observer.py:55,80; test_upstream_observer.py:193,211,212,218,223 (+4) |
| 95 | ExceptHandler | `Exception` | `relay_upstream_response` | pfb_dns_proxy.py:420,596; pfb_upstream_observer.py:55,80; test_upstream_observer.py:193,211,212,218,223 (+4) |
| 96 | If | `not _warned` | `relay_upstream_response` | pfb_dns_proxy.py:420,596; pfb_upstream_observer.py:55,80; test_upstream_observer.py:193,211,212,218,223 (+4) |

### src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py

| Line | Unit | Name or guard | Owner | Search consumers |
|---|---|---|---|---|
| 21 | binding | `DEFAULT_PORT` | `<module>` | pfsense_dot.py:86 |
| 24 | type | `DotConfigError` | `<module>` | pfb_dns_proxy.py:702,720; pfsense_dot.py:43,47,63,68,70 (+4); test_dot.py:121,141,145,175,178 (+1) |
| 29 | type | `DotSettings` | `<module>` | pfb_dns_proxy.py:696; pfsense_dot.py:62,85,97; test_connection_limits.py:70,394; test_dot.py:166,174,177,192,195 (+1); test_no_module.py:156 |
| 30 | field | `port` | `DotSettings` | pfb_dns_proxy.py:3,10,21,37,42 (+17); pfsense_dot.py:4,84,86; unbound_shim.py:294; frontend_helpers.py:45,50,58,59,60 (+14); test_connection_limits.py:196,229,323; test_dot.py:61,71,137,222,224 (+6); test_frontend_e2e.py:387,394,396,407,436 (+1); test_hostile.py:155,282; test_integration_unbound.py:71,72,81,82,157 (+13); test_listen_errors.py:31,39,101,122,134 (+7); test_no_module.py:128,161,178,205,256 (+2); test_privilege_drop.py:2,92,220,224,226 (+3); test_proxyv2.py:10; test_safesearch.py:270; test_unbound_clause_shape.py:3,4,6,35,62 (+5); test_unbound_shim.py:136; test_upstream_observer.py:392; pfblockerng.inc:692,743,744,752,753 (+113); pfblockerng.sh:388; test_smoke_dns_proxy.py:3,22,24,94,102 (+19); DnsProxyResolverMoveTest.php:10,11,12,31,89 (+52) |
| 31 | field | `chain_pem` | `DotSettings` | pfsense_dot.py:104; test_dot.py:61,81,86,88,137 |
| 32 | field | `key_pem` | `DotSettings` | pfsense_dot.py:104; test_dot.py:61,137,193 |
| 35 | function | `_text` | `<module>` | pfsense_dot.py:40,41,52,54,58 (+3) |
| 35 | parameter | `element` | `_text` | Bound in this function; direct calls indexed on its declaration |
| 35 | parameter | `child` | `_text` | Bound in this function; direct calls indexed on its declaration |
| 39 | function | `_decode` | `<module>` | pfsense_dot.py:57,82,83 |
| 39 | parameter | `entry` | `_decode` | Bound in this function; direct calls indexed on its declaration |
| 39 | parameter | `kind` | `_decode` | Bound in this function; direct calls indexed on its declaration |
| 39 | parameter | `field` | `_decode` | Bound in this function; direct calls indexed on its declaration |
| 39 | parameter | `where` | `_decode` | Bound in this function; direct calls indexed on its declaration |
| 42 | If | `not text` | `_decode` | pfsense_dot.py:39,57,82,83 |
| 44 | Try | `Try` | `_decode` | pfsense_dot.py:39,57,82,83 |
| 46 | ExceptHandler | `binascii.Error` | `_decode` | pfsense_dot.py:39,57,82,83 |
| 50 | function | `_ca_chain` | `<module>` | pfsense_dot.py:82 |
| 50 | parameter | `root` | `_ca_chain` | Bound in this function; direct calls indexed on its declaration |
| 50 | parameter | `cert` | `_ca_chain` | Bound in this function; direct calls indexed on its declaration |
| 50 | parameter | `where` | `_ca_chain` | Bound in this function; direct calls indexed on its declaration |
| 55 | While | `caref and caref not in seen and (caref in authorities)` | `_ca_chain` | pfsense_dot.py:50,82 |
| 62 | function | `read_settings` | `<module>` | pfb_dns_proxy.py:700; test_dot.py:60,71,80,86,88 (+5); test_integration_unbound.py:361,420 |
| 62 | parameter | `path` | `read_settings` | Bound in this function; direct calls indexed on its declaration |
| 65 | Try | `Try` | `read_settings` | pfb_dns_proxy.py:700; pfsense_dot.py:62; test_dot.py:60,71,80,86,88 (+5); test_integration_unbound.py:361,420 |
| 67 | ExceptHandler | `OSError` | `read_settings` | pfb_dns_proxy.py:700; pfsense_dot.py:62; test_dot.py:60,71,80,86,88 (+5); test_integration_unbound.py:361,420 |
| 69 | ExceptHandler | `ET.ParseError` | `read_settings` | pfb_dns_proxy.py:700; pfsense_dot.py:62; test_dot.py:60,71,80,86,88 (+5); test_integration_unbound.py:361,420 |
| 73 | If | `unbound is None` | `read_settings` | pfb_dns_proxy.py:700; pfsense_dot.py:62; test_dot.py:60,71,80,86,88 (+5); test_integration_unbound.py:361,420 |
| 76 | If | `not refid` | `read_settings` | pfb_dns_proxy.py:700; pfsense_dot.py:62; test_dot.py:60,71,80,86,88 (+5); test_integration_unbound.py:361,420 |
| 79 | If | `cert is None` | `read_settings` | pfb_dns_proxy.py:700; pfsense_dot.py:62; test_dot.py:60,71,80,86,88 (+5); test_integration_unbound.py:361,420 |
| 86 | IfExp | `port.isdecimal() and 0 < int(port) < 65536` | `read_settings` | pfb_dns_proxy.py:700; pfsense_dot.py:62; test_dot.py:60,71,80,86,88 (+5); test_integration_unbound.py:361,420 |
| 90 | function | `_refuse_passphrase` | `<module>` | pfsense_dot.py:111 |
| 97 | function | `server_context` | `<module>` | pfb_dns_proxy.py:701; test_connection_limits.py:70,394; test_dot.py:166,176,179,208,278; test_integration_unbound.py:366,425; test_no_module.py:156; test_privilege_drop.py:82 |
| 97 | parameter | `settings` | `server_context` | Bound in this function; direct calls indexed on its declaration |
| 104 | For | `(('chain.pem', settings.chain_pem), ('key.pem', settings.key_pem))` | `server_context` | pfb_dns_proxy.py:701; pfsense_dot.py:97; test_connection_limits.py:70,394; test_dot.py:166,176,179,208,278; test_integration_unbound.py:366,425; test_no_module.py:156; test_privilege_drop.py:82 |
| 110 | Try | `Try` | `server_context` | pfb_dns_proxy.py:701; pfsense_dot.py:97; test_connection_limits.py:70,394; test_dot.py:166,176,179,208,278; test_integration_unbound.py:366,425; test_no_module.py:156; test_privilege_drop.py:82 |
| 112 | ExceptHandler | `OSError` | `server_context` | pfb_dns_proxy.py:701; pfsense_dot.py:97; test_connection_limits.py:70,394; test_dot.py:166,176,179,208,278; test_integration_unbound.py:366,425; test_no_module.py:156; test_privilege_drop.py:82 |

### src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py

| Line | Unit | Name or guard | Owner | Search consumers |
|---|---|---|---|---|
| 8 | binding | `SIGNATURE` | `<module>` | proxyv2.py:19; test_proxyv2.py:8,11,12,13,14 (+1) |
| 9 | binding | `_VERSION_PROXY` | `<module>` | proxyv2.py:19 |
| 12 | function | `header` | `<module>` | dnswire.py:267; pfb_dns_proxy.py:4,26,43,171,331 (+11); pfb_upstream_observer.py:15; proxyv2.py:1; unbound_shim.py:42,156; frontend_helpers.py:77,174,180,207,208 (+2); test_dnswire.py:227; test_dot.py:262,342; test_frontend_e2e.py:223,427,428; test_hostile.py:3,86,110,334; test_integration_unbound.py:4; test_no_module.py:144,145,171; test_proxyv2.py:1,22,26,30,34 (+5); test_safesearch.py:284,286; test_upstream_observer.py:198; pfb_unbound.py:2556,5660; pfblockerng.inc:245,1795,1842,1856,1920 (+232); pfblockerng.sh:162,489,499,501,502 (+16); unboundmodule.py:97,108,245,396,432 (+1); test_smoke_dns_proxy.py:6,539 |
| 12 | parameter | `src` | `header` | Bound in this function; direct calls indexed on its declaration |
| 12 | parameter | `dst` | `header` | Bound in this function; direct calls indexed on its declaration |
| 12 | parameter | `tcp` | `header` | Bound in this function; direct calls indexed on its declaration |
| 15 | If | `src_ip.version != dst_ip.version` | `header` | dnswire.py:267; pfb_dns_proxy.py:4,26,43,171,331 (+11); pfb_upstream_observer.py:15; proxyv2.py:1,12; unbound_shim.py:42,156; frontend_helpers.py:77,174,180,207,208 (+2); test_dnswire.py:227; test_dot.py:262,342; test_frontend_e2e.py:223,427,428; test_hostile.py:3,86,110,334; test_integration_unbound.py:4; test_no_module.py:144,145,171; test_proxyv2.py:1,22,26,30,34 (+5); test_safesearch.py:284,286; test_upstream_observer.py:198; pfb_unbound.py:2556,5660; pfblockerng.inc:245,1795,1842,1856,1920 (+232); pfblockerng.sh:162,489,499,501,502 (+16); unboundmodule.py:97,108,245,396,432 (+1); test_smoke_dns_proxy.py:6,539 |
| 17 | IfExp | `src_ip.version == 4` | `header` | dnswire.py:267; pfb_dns_proxy.py:4,26,43,171,331 (+11); pfb_upstream_observer.py:15; proxyv2.py:1,12; unbound_shim.py:42,156; frontend_helpers.py:77,174,180,207,208 (+2); test_dnswire.py:227; test_dot.py:262,342; test_frontend_e2e.py:223,427,428; test_hostile.py:3,86,110,334; test_integration_unbound.py:4; test_no_module.py:144,145,171; test_proxyv2.py:1,22,26,30,34 (+5); test_safesearch.py:284,286; test_upstream_observer.py:198; pfb_unbound.py:2556,5660; pfblockerng.inc:245,1795,1842,1856,1920 (+232); pfblockerng.sh:162,489,499,501,502 (+16); unboundmodule.py:97,108,245,396,432 (+1); test_smoke_dns_proxy.py:6,539 |
| 19 | IfExp | `tcp` | `header` | dnswire.py:267; pfb_dns_proxy.py:4,26,43,171,331 (+11); pfb_upstream_observer.py:15; proxyv2.py:1,12; unbound_shim.py:42,156; frontend_helpers.py:77,174,180,207,208 (+2); test_dnswire.py:227; test_dot.py:262,342; test_frontend_e2e.py:223,427,428; test_hostile.py:3,86,110,334; test_integration_unbound.py:4; test_no_module.py:144,145,171; test_proxyv2.py:1,22,26,30,34 (+5); test_safesearch.py:284,286; test_upstream_observer.py:198; pfb_unbound.py:2556,5660; pfblockerng.inc:245,1795,1842,1856,1920 (+232); pfblockerng.sh:162,489,499,501,502 (+16); unboundmodule.py:97,108,245,396,432 (+1); test_smoke_dns_proxy.py:6,539 |

### src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py

| Line | Unit | Name or guard | Owner | Search consumers |
|---|---|---|---|---|
| 27 | binding | `MODULE_ID` | `<module>` | pfb_dns_proxy.py:121,132,324,325; test_upstream_observer.py:97,106,130,139,160 (+2) |
| 29 | binding | `RR_TYPE_A` | `<module>` | unbound_shim.py:392; test_unbound_shim.py:49,225,240,251,259 (+1); test_upstream_observer.py:74,176; pfb_unbound.py:82,1801,7295,7298,7338 (+4); unboundmodule.py:36,79,385,416,430 |
| 30 | binding | `RR_TYPE_NS` | `<module>` | unbound_shim.py:398; pfb_unbound.py:88,1808; unboundmodule.py:43,80 |
| 31 | binding | `RR_TYPE_CNAME` | `<module>` | unbound_shim.py:395; pfb_unbound.py:85,1804; unboundmodule.py:39,81 |
| 32 | binding | `RR_TYPE_PTR` | `<module>` | unbound_shim.py:399; pfb_unbound.py:89,1809; unboundmodule.py:44,84 |
| 33 | binding | `RR_TYPE_MX` | `<module>` | unbound_shim.py:397; pfb_unbound.py:87,1807; unboundmodule.py:42,83 |
| 34 | binding | `RR_TYPE_TXT` | `<module>` | unbound_shim.py:402; pfb_unbound.py:92,1811,7481,7500; unboundmodule.py:46,85 |
| 35 | binding | `RR_TYPE_SIG` | `<module>` | unbound_shim.py:400; pfb_unbound.py:90,1806; unboundmodule.py:41,82 |
| 36 | binding | `RR_TYPE_AAAA` | `<module>` | unbound_shim.py:393; test_unbound_shim.py:195; test_upstream_observer.py:109,116; pfb_unbound.py:83,1802,7338,7411,7450 (+3); unboundmodule.py:37,86 |
| 37 | binding | `RR_TYPE_SRV` | `<module>` | unbound_shim.py:401; pfb_unbound.py:91,1810; unboundmodule.py:45,87 |
| 38 | binding | `RR_TYPE_DNAME` | `<module>` | unbound_shim.py:396; pfb_unbound.py:86,1805; unboundmodule.py:40,88 |
| 39 | binding | `RR_TYPE_ANY` | `<module>` | unbound_shim.py:394; pfb_unbound.py:84,1803,7635,7639; unboundmodule.py:38,89 |
| 40 | binding | `RR_CLASS_IN` | `<module>` | unbound_shim.py:169,189,261,391; test_safesearch.py:237; test_unbound_shim.py:225,240,251,259,308; pfb_unbound.py:81,7300,7367,7418,7452 (+3); unboundmodule.py:47,92,386,416,431 |
| 43 | binding | `PKT_QR` | `<module>` | unbound_shim.py:50,385; test_safesearch.py:237; test_unbound_shim.py:225,240,251,259,308 (+1); pfb_unbound.py:76,7300,7367,7418,7452 (+3); unboundmodule.py:49,96,102,417,432 (+1) |
| 44 | binding | `PKT_AA` | `<module>` | unbound_shim.py:50,382; test_unbound_shim.py:259; unboundmodule.py:52,103,462,478,488 |
| 45 | binding | `PKT_TC` | `<module>` | unbound_shim.py:50,388 |
| 46 | binding | `PKT_RD` | `<module>` | unbound_shim.py:50,387; pfb_unbound.py:78,7367; unboundmodule.py:51,104,366,417,432 (+1) |
| 47 | binding | `PKT_CD` | `<module>` | unbound_shim.py:51,384 |
| 48 | binding | `PKT_RA` | `<module>` | unbound_shim.py:51,386; test_unbound_shim.py:225,308; pfb_unbound.py:77,3933,7300,7367,7418 (+4); unboundmodule.py:50,105,417,432,482 |
| 49 | binding | `PKT_AD` | `<module>` | unbound_shim.py:51,383; test_unbound_shim.py:328,337,342 |
| 50 | binding | `_PKT_WIRE` | `<module>` | unbound_shim.py:283 |
| 53 | binding | `RCODE_NOERROR` | `<module>` | pfb_dns_proxy.py:368,409,416; unbound_shim.py:331,389; test_unbound_shim.py:212; pfb_unbound.py:79,7305,7344,7425,7467 (+2); unboundmodule.py:54,110,362,420 |
| 54 | binding | `RCODE_NXDOMAIN` | `<module>` | pfb_dns_proxy.py:368; unbound_shim.py:390; test_frontend_e2e.py:293; pfb_unbound.py:80,2555,2582,7438,7626; unboundmodule.py:55,111,362 |
| 57 | binding | `MODULE_EVENT_NEW` | `<module>` | pfb_dns_proxy.py:358; pfb_upstream_observer.py:33,71; unbound_shim.py:376; test_safesearch.py:234,254; test_upstream_observer.py:150; pfb_unbound.py:70,7407,7672; unboundmodule.py:57,119 |
| 58 | binding | `MODULE_EVENT_PASS` | `<module>` | pfb_upstream_observer.py:34,71; unbound_shim.py:377; test_upstream_observer.py:151; pfb_unbound.py:71,7407,7672; unboundmodule.py:58,120 |
| 59 | binding | `MODULE_EVENT_MODDONE` | `<module>` | pfb_dns_proxy.py:372,404; pfb_upstream_observer.py:32,73; unbound_shim.py:375; test_frontend_e2e.py:291; test_upstream_observer.py:152; pfb_unbound.py:69,7676; unboundmodule.py:59,121 |
| 60 | binding | `MODULE_WAIT_MODULE` | `<module>` | pfb_dns_proxy.py:359; pfb_upstream_observer.py:36,72; unbound_shim.py:380; test_safesearch.py:235,254; test_unbound_shim.py:215,216; test_upstream_observer.py:150,151; pfb_unbound.py:74,7673; unboundmodule.py:61,130 |
| 61 | binding | `MODULE_RESTART_NEXT` | `<module>` | pfb_dns_proxy.py:375,385,395; unbound_shim.py:379; test_frontend_e2e.py:278; test_safesearch.py:1,240,254; pfb_unbound.py:73,7320,7324,7383; unboundmodule.py:63,132,276 |
| 62 | binding | `MODULE_WAIT_SUBQUERY` | `<module>` | unbound_shim.py:381; pfb_unbound.py:75; unboundmodule.py:62,131 |
| 63 | binding | `MODULE_ERROR` | `<module>` | pfb_dns_proxy.py:363,379,396; pfb_upstream_observer.py:31,76; unbound_shim.py:374; test_frontend_e2e.py:267; test_upstream_observer.py:153; pfb_unbound.py:68,7303,7370,7380,7422 (+4); unboundmodule.py:64,133 |
| 64 | binding | `MODULE_FINISHED` | `<module>` | pfb_dns_proxy.py:380; pfb_upstream_observer.py:35,74; unbound_shim.py:378; test_frontend_e2e.py:294,304; test_unbound_shim.py:322,349,353; test_upstream_observer.py:152; pfb_unbound.py:72,7308,7351,7360,7427 (+6); unboundmodule.py:60,129 |
| 66 | binding | `sec_status_unchecked` | `<module>` | unbound_shim.py:158,420; test_unbound_shim.py:230; unboundmodule.py:66,143,456 |
| 67 | binding | `sec_status_bogus` | `<module>` | unbound_shim.py:416; unboundmodule.py:67,144 |
| 68 | binding | `sec_status_indeterminate` | `<module>` | unbound_shim.py:417; pfb_unbound.py:107; unboundmodule.py:68,145 |
| 69 | binding | `sec_status_insecure` | `<module>` | unbound_shim.py:418; pfb_unbound.py:108,7307,7347; unboundmodule.py:69,146 |
| 70 | binding | `sec_status_secure` | `<module>` | unbound_shim.py:419; unboundmodule.py:70,147 |
| 72 | binding | `_MODULE_COUNT` | `<module>` | unbound_shim.py:310 |
| 75 | binding | `callbacks` | `<module>` | unbound_shim.py:8,74,97,348,361 (+1); test_frontend_e2e.py:113,119,324; test_unbound_shim.py:44,46,97; test_upstream_observer.py:51,99; pfblockerng.inc:5581 |
| 78 | function | `_log` | `<module>` | unbound_shim.py:84,88,92; test_integration_unbound.py:565; test_upstream_observer.py:305 |
| 78 | parameter | `level` | `_log` | Bound in this function; direct calls indexed on its declaration |
| 78 | parameter | `msg` | `_log` | Bound in this function; direct calls indexed on its declaration |
| 83 | function | `log_info` | `<module>` | pfb_dns_proxy.py:751; unbound_shim.py:405; test_unbound_shim.py:75,322,327,336,341; pfb_unbound.py:96,905,914,1169,1559 (+10); unboundmodule.py:23,150 |
| 83 | parameter | `msg` | `log_info` | Bound in this function; direct calls indexed on its declaration |
| 87 | function | `log_warn` | `<module>` | pfb_dns_proxy.py:238,350,362,429,510 (+1); pfb_upstream_observer.py:37,53,56,98; unbound_shim.py:406; test_connection_limits.py:192,225,446; test_hostile.py:150,184; test_no_module.py:203; test_unbound_shim.py:76; test_upstream_observer.py:138; pfb_unbound.py:97,1365; unboundmodule.py:25,168 |
| 87 | parameter | `msg` | `log_warn` | Bound in this function; direct calls indexed on its declaration |
| 91 | function | `log_err` | `<module>` | pfb_dns_proxy.py:378,395,468,703,749; unbound_shim.py:355,367,404; test_connection_limits.py:437; test_hostile.py:185; test_unbound_shim.py:77; pfb_unbound.py:95,7700; unboundmodule.py:24,159 |
| 91 | parameter | `msg` | `log_err` | Bound in this function; direct calls indexed on its declaration |
| 95 | function | `_registrar` | `<module>` | unbound_shim.py:103,104,105,106,107 |
| 95 | parameter | `kind` | `_registrar` | Bound in this function; direct calls indexed on its declaration |
| 96 | function | `register` | `_registrar` | pfb_upstream_observer.py:56; unbound_shim.py:100; conftest.py:42; frontend_helpers.py:148,149; test_listen_errors.py:61; test_no_module.py:244; test_upstream_observer.py:60,64,387; pfb_unbound.py:1574; pfblockerng.inc:8561,18407; pyproject.toml:126 |
| 96 | parameter | `callback` | `_registrar.register` | Bound in this function; direct calls indexed on its declaration |
| 96 | parameter | `env` | `_registrar.register` | Bound in this function; direct calls indexed on its declaration |
| 96 | parameter | `id` | `_registrar.register` | Bound in this function; direct calls indexed on its declaration |
| 103 | binding | `register_inplace_cb_reply` | `<module>` | unbound_shim.py:411; test_unbound_shim.py:90,132,146; pfb_unbound.py:102,1558,1559; unboundmodule.py:27,177,202,215,226 |
| 104 | binding | `register_inplace_cb_reply_cache` | `<module>` | unbound_shim.py:412; test_unbound_shim.py:91; pfb_unbound.py:103,1562,1563; unboundmodule.py:28,199 |
| 105 | binding | `register_inplace_cb_reply_local` | `<module>` | unbound_shim.py:413; test_unbound_shim.py:92; pfb_unbound.py:104,1566,1567; unboundmodule.py:29,212 |
| 106 | binding | `register_inplace_cb_reply_servfail` | `<module>` | unbound_shim.py:414; test_unbound_shim.py:93; pfb_unbound.py:105,1570,1571; unboundmodule.py:30,223 |
| 107 | binding | `register_inplace_cb_query_response` | `<module>` | pfb_upstream_observer.py:38,55; unbound_shim.py:410; test_unbound_shim.py:94,162,175; test_upstream_observer.py:64; pfb_unbound.py:101,1579,1580,1582; unboundmodule.py:31,235 |
| 110 | function | `storeQueryInCache` | `<module>` | unbound_shim.py:7,421; test_safesearch.py:95; test_unbound_shim.py:116; pfb_unbound.py:109,7354,7373; unboundmodule.py:72,271,312,320 |
| 110 | parameter | `qstate` | `storeQueryInCache` | Bound in this function; direct calls indexed on its declaration |
| 110 | parameter | `qinfo` | `storeQueryInCache` | Bound in this function; direct calls indexed on its declaration |
| 110 | parameter | `msgrep` | `storeQueryInCache` | Bound in this function; direct calls indexed on its declaration |
| 110 | parameter | `is_referral` | `storeQueryInCache` | Bound in this function; direct calls indexed on its declaration |
| 114 | function | `invalidateQueryInCache` | `<module>` | unbound_shim.py:7,403; test_safesearch.py:96; test_unbound_shim.py:116; pfb_unbound.py:94,7348,7372; unboundmodule.py:73,317 |
| 114 | parameter | `qstate` | `invalidateQueryInCache` | Bound in this function; direct calls indexed on its declaration |
| 114 | parameter | `qinfo` | `invalidateQueryInCache` | Bound in this function; direct calls indexed on its declaration |
| 122 | type | `RRSetKey` | `<module>` | unbound_shim.py:141,219 |
| 123 | field | `type_str` | `RRSetKey` | dnswire.py:85; pfb_dns_proxy.py:350,362; unbound_shim.py:185,219; test_unbound_shim.py:232,245,283; pfb_unbound.py:2738,2742,3533,3535,3540 (+5) |
| 127 | type | `RRSetData` | `<module>` | unbound_shim.py:136,219 |
| 128 | field | `count` | `RRSetData` | dnswire.py:280,281; unbound_shim.py:223,224,225; test_dnswire.py:59,222; test_hostile.py:49,50,51,53,60 (+6); test_integration_unbound.py:623; test_unbound_shim.py:233,302; test_upstream_observer.py:233,234,235; pfb_unbound.py:310,320,798,893,1732 (+22); pfblockerng.inc:401,1367,1368,1369,1635 (+101); pfblockerng.sh:174,306,890,1124,1210 (+23); conftest.py:51,52; test_smoke_dns_proxy.py:842; DnsProxyResolverMoveTest.php:114,142 |
| 129 | field | `rrsig_count` | `RRSetData` | unbound_shim.py:215; test_unbound_shim.py:233,302,303 |
| 130 | field | `rr_data` | `RRSetData` | unbound_shim.py:5,213,223; test_unbound_shim.py:234,284,302; pfb_unbound.py:2813,3539,7264,7551 |
| 131 | field | `rr_ttl` | `RRSetData` | unbound_shim.py:214,224 |
| 135 | type | `RRSetEntry` | `<module>` | unbound_shim.py:142,219 |
| 136 | field | `data` | `RRSetEntry` | dnswire.py:198,210,212,216,218 (+18); pfb_dns_proxy.py:96,267,271,284,286 (+11); pfb_upstream_observer.py:16,89; unbound_shim.py:213,214,215,222,223 (+4); dot_helpers.py:49,50; frontend_helpers.py:154,155,173,175,176 (+4); test_hostile.py:142,143,343,345; test_integration_unbound.py:641,642,643,645,646; test_no_module.py:66,67; test_unbound_shim.py:185,188,233,234,284 (+3); test_upstream_observer.py:82,261,262,263,285; pfb_unbound.py:630,708,711,713,797 (+33); pfblockerng.inc:459,474,475,1601,1636 (+160); pfblockerng.sh:174,209,593,595,613 (+13); unboundmodule.py:181,276,374,392,456; test_smoke_dns_proxy.py:950 |
| 140 | type | `RRSet` | `<module>` | unbound_shim.py:145,204,219 |
| 141 | field | `rk` | `RRSet` | test_unbound_shim.py:232,245,283; pfb_unbound.py:2736,2738,2741,2742,3531 (+4) |
| 142 | field | `entry` | `RRSet` | pfsense_dot.py:39,40,41,78; unbound_shim.py:213,214,215,222,340; dot_helpers.py:54; test_safesearch.py:164; test_unbound_shim.py:233,234,284,301,303; pfb_unbound.py:272,542,543,695,713 (+126); pfblockerng.inc:1320,1361,1362,1365,1367 (+140); pfblockerng.sh:390,489,579,582,624 (+13); unboundmodule.py:294,318,320,325; test_smoke_dns_proxy.py:684; DnsProxyResolverMoveTest.php:239,817,826,827,828 (+11) |
| 145 | type | `RRSets` | `<module>` | unbound_shim.py:155,196,199 |
| 148 | function | `__getitem__` | `RRSets` | unbound_shim.py:150,151,312; pfb_unbound.py:6502; unboundmodule.py:337 |
| 148 | parameter | `index` | `RRSets.__getitem__` | Bound in this function; direct calls indexed on its declaration |
| 149 | If | `isinstance(index, int)` | `RRSets.__getitem__` | unbound_shim.py:148,150,151,312; pfb_unbound.py:6502; unboundmodule.py:337 |
| 150 | IfExp | `0 <= index < len(self)` | `RRSets.__getitem__` | unbound_shim.py:148,151,312; pfb_unbound.py:6502; unboundmodule.py:337 |
| 154 | type | `reply_info` | `<module>` | unbound_shim.py:146,244,346,415; test_unbound_shim.py:219; pfb_unbound.py:106,2729,2746,3484,3838 (+3); unboundmodule.py:98,245,369,391,472 |
| 155 | function | `__init__` | `reply_info` | pfb_dns_proxy.py:298,558,592,600,635; unbound_shim.py:169,233,260,309,327; frontend_constants.py:60,61; frontend_helpers.py:107,135,182,221,236; test_connection_limits.py:36,37,290; test_hostile.py:139,336; test_integration_unbound.py:104,156; test_no_module.py:63; pfb_unbound.py:995,1589,3421,3422,6490; unboundmodule.py:425 |
| 155 | parameter | `flags` | `reply_info.__init__` | Bound in this function; direct calls indexed on its declaration |
| 155 | parameter | `rrsets` | `reply_info.__init__` | Bound in this function; direct calls indexed on its declaration |
| 155 | parameter | `counts` | `reply_info.__init__` | Bound in this function; direct calls indexed on its declaration |
| 155 | parameter | `ttl` | `reply_info.__init__` | Bound in this function; direct calls indexed on its declaration |
| 156 | field write | `self.flags` | `reply_info.__init__` | dnswire.py:108,116,120,268,272 (+1); pfb_dns_proxy.py:252,253,258,260,272 (+10); pfb_upstream_observer.py:15,88; unbound_shim.py:155,236,244,245,256 (+2); frontend_helpers.py:88,89,97,120,121; test_dnswire.py:15,16,46,50,51 (+2); test_frontend_e2e.py:69,98,211; test_hostile.py:41,42,112,350,352; test_integration_unbound.py:285,668; test_no_module.py:109; test_safesearch.py:124,152; test_unbound_shim.py:230,262; test_upstream_observer.py:76,83,117,177,212 (+4); pfb_unbound.py:1004,1513,3929,3930,3932 (+5); pfblockerng.inc:415,1176,7046,7093,7100 (+10); unboundmodule.py:48,95,98,245,366 (+14) |
| 157 | field write | `self.ttl` | `reply_info.__init__` | dnswire.py:101,285,290,332,367 (+5); pfb_dns_proxy.py:247; unbound_shim.py:155,208,214,224,243 (+1); test_dnswire.py:19,20,111,136; test_safesearch.py:165; test_unbound_shim.py:230; pfb_unbound.py:2750,2751,3637,3640,3641 (+2); pfblockerng.inc:19855 |
| 158 | field write | `self.security` | `reply_info.__init__` | test_unbound_shim.py:230; pfb_unbound.py:5572,7307,7326,7347,7426 (+3); pfblockerng.inc:3486,5607,6944; unboundmodule.py:65,136,140,402,455 (+3); pyproject.toml:30 |
| 159 | field write | `self.an_numrrsets` | `reply_info.__init__` | test_unbound_shim.py:230,244,278,300; pfb_unbound.py:3529,3530,7259,7280,7538 (+1); unboundmodule.py:400,485 |
| 159 | field write | `self.ns_numrrsets` | `reply_info.__init__` | test_unbound_shim.py:244,278 |
| 159 | field write | `self.ar_numrrsets` | `reply_info.__init__` | test_unbound_shim.py:278,291 |
| 160 | field write | `self.rrsets` | `reply_info.__init__` | unbound_shim.py:5,146,155,165,197 (+8); test_unbound_shim.py:231,245,246,283,284 (+2); pfb_unbound.py:2735,2736,2738,2741,2742 (+6); unboundmodule.py:401,452,485 |
| 161 | field write | `self.authoritative` | `reply_info.__init__` | unbound_shim.py:245; frontend_constants.py:36; test_integration_unbound.py:56,157,161,162,163 (+8); test_unbound_shim.py:262; pfb_unbound.py:555,565,590,2558,2567; pfblockerng.inc:790,5884,5941,6226,6337 (+1); unboundmodule.py:103,237,282,283,304 (+4) |
| 164 | function | `rrset_count` | `reply_info` | test_unbound_shim.py:244 |
| 168 | type | `query_info` | `<module>` | pfb_dns_proxy.py:288,354; unbound_shim.py:235,254,284,327,409; test_unbound_shim.py:50,191,195,200; test_upstream_observer.py:81,83; pfb_unbound.py:100,2676,2720,3179,3482 (+4); unboundmodule.py:294,325,359,373 |
| 169 | function | `__init__` | `query_info` | pfb_dns_proxy.py:298,558,592,600,635; unbound_shim.py:155,233,260,309,327; frontend_constants.py:60,61; frontend_helpers.py:107,135,182,221,236; test_connection_limits.py:36,37,290; test_hostile.py:139,336; test_integration_unbound.py:104,156; test_no_module.py:63; pfb_unbound.py:995,1589,3421,3422,6490; unboundmodule.py:425 |
| 169 | parameter | `qname_str` | `query_info.__init__` | Bound in this function; direct calls indexed on its declaration |
| 169 | parameter | `qtype` | `query_info.__init__` | Bound in this function; direct calls indexed on its declaration |
| 169 | parameter | `qclass` | `query_info.__init__` | Bound in this function; direct calls indexed on its declaration |
| 170 | field write | `self.qname_str` | `query_info.__init__` | pfb_upstream_observer.py:86; unbound_shim.py:169,176,181; test_safesearch.py:89,93,237,238; test_unbound_shim.py:196,235,285; pfb_unbound.py:2665,2667,2679,7299,7358 (+8); unboundmodule.py:379,416,486 |
| 171 | field write | `self.qtype` | `query_info.__init__` | dnswire.py:92,277,279,329; pfb_dns_proxy.py:272,275,276,288,350 (+3); pfb_upstream_observer.py:15,87; unbound_shim.py:169,185,254; frontend_helpers.py:32,41,119; test_hostile.py:36; test_safesearch.py:110,117,120,123,129 (+4); test_unbound_shim.py:49,50,199; test_upstream_observer.py:74,81,83,116,176 (+3); pfb_unbound.py:1255,3211,7156,7162,7163 (+4); unboundmodule.py:385,425,430,435; test_smoke_dns_proxy.py:432 |
| 172 | field write | `self.qclass` | `query_info.__init__` | dnswire.py:93,277,279,329; pfb_dns_proxy.py:354,398; unbound_shim.py:169,189,254; test_hostile.py:4,36,259,311; test_safesearch.py:153; test_unbound_shim.py:199; unboundmodule.py:386,425,431,436 |
| 175 | function | `qname` | `query_info` | pfb_dns_proxy.py:272,275,276,288; pfb_upstream_observer.py:15,86; test_frontend_e2e.py:150,153,155; test_unbound_shim.py:198; test_upstream_observer.py:115,175,212,246,247 (+1); pfb_unbound.py:1328,2765,3216,5086,7299 (+6); unboundmodule.py:378,425,429,434,486 |
| 179 | function | `qname_list` | `query_info` | test_unbound_shim.py:197; pfb_unbound.py:2758,2760,2763,2765,2773 (+2); unboundmodule.py:380,384,486 |
| 184 | function | `qtype_str` | `query_info` | test_unbound_shim.py:199,200; pfb_unbound.py:2722,2723,2724,2725,2739 (+1) |
| 188 | function | `qclass_str` | `query_info` | test_unbound_shim.py:199 |
| 189 | IfExp | `self.qclass == RR_CLASS_IN` | `query_info.qclass_str` | unbound_shim.py:188; test_unbound_shim.py:199 |
| 192 | function | `_rr_data` | `<module>` | unbound_shim.py:213,223 |
| 192 | parameter | `rdata` | `_rr_data` | Bound in this function; direct calls indexed on its declaration |
| 196 | function | `_build_rrsets` | `<module>` | unbound_shim.py:243 |
| 196 | parameter | `sections` | `_build_rrsets` | Bound in this function; direct calls indexed on its declaration |
| 202 | For | `sections` | `_build_rrsets` | unbound_shim.py:196,243 |
| 205 | For | `section` | `_build_rrsets` | unbound_shim.py:196,243 |
| 206 | If | `rr.rtype == dnswire.TYPE_OPT` | `_build_rrsets` | unbound_shim.py:196,243 |
| 210 | If | `rr.rtype == dnswire.TYPE_RRSIG and len(rr.rdata) >= 2` | `_build_rrsets` | unbound_shim.py:196,243 |
| 212 | If | `covered is not None` | `_build_rrsets` | unbound_shim.py:196,243 |
| 218 | If | `rrset is None` | `_build_rrsets` | unbound_shim.py:196,243 |
| 230 | type | `DnsMsg` | `<module>` | pfb_dns_proxy.py:256,267,291,369,402; unbound_shim.py:248,284,330; test_unbound_shim.py:276,290,299; test_upstream_observer.py:78,83 |
| 233 | function | `__init__` | `DnsMsg` | pfb_dns_proxy.py:298,558,592,600,635; unbound_shim.py:155,169,260,309,327; frontend_constants.py:60,61; frontend_helpers.py:107,135,182,221,236; test_connection_limits.py:36,37,290; test_hostile.py:139,336; test_integration_unbound.py:104,156; test_no_module.py:63; pfb_unbound.py:995,1589,3421,3422,6490; unboundmodule.py:425 |
| 235 | parameter | `qinfo` | `DnsMsg.__init__` | Bound in this function; direct calls indexed on its declaration |
| 236 | parameter | `flags` | `DnsMsg.__init__` | Bound in this function; direct calls indexed on its declaration |
| 237 | parameter | `answer` | `DnsMsg.__init__` | Bound in this function; direct calls indexed on its declaration |
| 238 | parameter | `authority` | `DnsMsg.__init__` | Bound in this function; direct calls indexed on its declaration |
| 239 | parameter | `additional` | `DnsMsg.__init__` | Bound in this function; direct calls indexed on its declaration |
| 241 | field write | `self.qinfo` | `DnsMsg.__init__` | pfb_dns_proxy.py:288,289,291,398,402; pfb_upstream_observer.py:86,87; unbound_shim.py:110,114,231,235,254 (+4); test_frontend_e2e.py:115,117; test_hostile.py:311; test_safesearch.py:88,89,92,93,237 (+1); test_unbound_shim.py:116,127,129,135,195 (+6); test_upstream_observer.py:141; pfb_unbound.py:2665,2666,2667,2676,2679 (+43); unboundmodule.py:190,271,294,317,325 (+4) |
| 242 | field write | `self.answer` | `DnsMsg.__init__` | dnswire.py:337; pfb_dns_proxy.py:88,260,374,388,390 (+4); pfb_upstream_observer.py:11,20,94; pfsense_dot.py:91; unbound_shim.py:237,243,269,279; frontend_constants.py:36; frontend_helpers.py:77,112,125,155,211 (+1); test_connection_limits.py:135,328,329,407; test_dnswire.py:116; test_dot.py:260,329; test_frontend_e2e.py:144,181,189,221,222 (+1); test_hostile.py:124,270; test_integration_unbound.py:326,385,539,552; test_no_module.py:115,140,170,277,288 (+1); test_safesearch.py:67,68,78,186,238; test_unbound_shim.py:226,252,260,309,311; test_upstream_observer.py:434; pfb_unbound.py:1255,1256,1257,1261,1286 (+26); pfblockerng.inc:3969,4253,6115,6145,6407 (+3); unboundmodule.py:103,139,284,297,313 (+7); test_smoke_dns_proxy.py:33,35,398,443,444 (+20) |
| 242 | field write | `self.authority` | `DnsMsg.__init__` | dnswire.py:111,280,307,330,337; pfb_dns_proxy.py:88,260; unbound_shim.py:238,243,256,270,279; frontend_helpers.py:95,97; test_dnswire.py:36,53,71,116; test_frontend_e2e.py:90,91,122,299; test_unbound_shim.py:241,312; pfb_unbound.py:247,254,258,362,368 (+8); pfblockerng.inc:329,2754,2755,2772,2775 (+12); unboundmodule.py:438,441 |
| 242 | field write | `self.additional` | `DnsMsg.__init__` | dnswire.py:112,280,308,330; pfb_dns_proxy.py:88,246,253,259,260 (+1); unbound_shim.py:239,243,255,256,271 (+1); frontend_helpers.py:40,41,93,94,97; test_dnswire.py:53,112,113; test_frontend_e2e.py:101; test_integration_unbound.py:640; test_safesearch.py:154,160,165; test_unbound_shim.py:274,289,291,312; pfb_unbound.py:453; pfblockerng.inc:10720,12806; pfblockerng.sh:82; unboundmodule.py:438,442 |
| 244 | field write | `self.rep` | `DnsMsg.__init__` | pfb_dns_proxy.py:258,402,412; pfb_upstream_observer.py:88; unbound_shim.py:231,245,346,353; test_frontend_e2e.py:115,116,117,124; test_unbound_shim.py:127,129,135,229,230 (+15); pfb_unbound.py:2729,2734,2735,2736,2738 (+43); pfblockerng.inc:8186,8834; unboundmodule.py:65,136,190,227,244 (+9) |
| 245 | IfExp | `flags & dnswire.AA` | `DnsMsg.__init__` | pfb_dns_proxy.py:298,558,592,600,635; unbound_shim.py:155,169,233,260,309 (+1); frontend_constants.py:60,61; frontend_helpers.py:107,135,182,221,236; test_connection_limits.py:36,37,290; test_hostile.py:139,336; test_integration_unbound.py:104,156; test_no_module.py:63; pfb_unbound.py:995,1589,3421,3422,6490; unboundmodule.py:425 |
| 248 | function | `from_message` | `DnsMsg` | pfb_dns_proxy.py:369; test_unbound_shim.py:276,290,299 |
| 248 | parameter | `message` | `DnsMsg.from_message` | Bound in this function; direct calls indexed on its declaration |
| 248 | parameter | `fallback` | `DnsMsg.from_message` | Bound in this function; direct calls indexed on its declaration |
| 251 | IfExp | `message.questions` | `DnsMsg.from_message` | pfb_dns_proxy.py:369; unbound_shim.py:248; test_unbound_shim.py:276,290,299 |
| 252 | If | `question is None` | `DnsMsg.from_message` | pfb_dns_proxy.py:369; unbound_shim.py:248; test_unbound_shim.py:276,290,299 |
| 259 | type | `DNSMessage` | `<module>` | dnswire.py:337; unbound_shim.py:5,373; test_dnswire.py:116; test_safesearch.py:237; test_unbound_shim.py:219,225,240,251,259 (+1); pfb_unbound.py:93,7300,7367,7418,7452 (+4); conftest.py:59; unboundmodule.py:34,361,408,416,423 (+3) |
| 260 | function | `__init__` | `DNSMessage` | pfb_dns_proxy.py:298,558,592,600,635; unbound_shim.py:155,169,233,309,327; frontend_constants.py:60,61; frontend_helpers.py:107,135,182,221,236; test_connection_limits.py:36,37,290; test_hostile.py:139,336; test_integration_unbound.py:104,156; test_no_module.py:63; pfb_unbound.py:995,1589,3421,3422,6490; unboundmodule.py:425 |
| 261 | parameter | `rr_name` | `DNSMessage.__init__` | Bound in this function; direct calls indexed on its declaration |
| 261 | parameter | `rr_type` | `DNSMessage.__init__` | Bound in this function; direct calls indexed on its declaration |
| 261 | parameter | `rr_class` | `DNSMessage.__init__` | Bound in this function; direct calls indexed on its declaration |
| 261 | parameter | `query_flags` | `DNSMessage.__init__` | Bound in this function; direct calls indexed on its declaration |
| 261 | parameter | `default_ttl` | `DNSMessage.__init__` | Bound in this function; direct calls indexed on its declaration |
| 263 | field write | `self.rr_name` | `DNSMessage.__init__` | unbound_shim.py:261,276,284 |
| 264 | field write | `self.rr_type` | `DNSMessage.__init__` | unbound_shim.py:261,284 |
| 265 | field write | `self.rr_class` | `DNSMessage.__init__` | unbound_shim.py:261,284 |
| 266 | field write | `self.query_flags` | `DNSMessage.__init__` | unbound_shim.py:261,283,327,329; unboundmodule.py:366 |
| 267 | field write | `self.default_ttl` | `DNSMessage.__init__` | unbound_shim.py:261 |
| 268 | field write | `self.question` | `DNSMessage.__init__` | dnswire.py:276,327,328,329; pfb_dns_proxy.py:251,346,350,354,362 (+1); unbound_shim.py:250,251,252,253,254; frontend_helpers.py:115,116,119; test_dnswire.py:24,58,76,81; test_frontend_e2e.py:100,237; test_hostile.py:50,66,110; pfblockerng.inc:4255,6030,6033,6091,6644; unboundmodule.py:359,374,378,438,439 |
| 269 | field write | `self.answer` | `DNSMessage.__init__` | dnswire.py:337; pfb_dns_proxy.py:88,260,374,388,390 (+4); pfb_upstream_observer.py:11,20,94; pfsense_dot.py:91; unbound_shim.py:237,242,243,279; frontend_constants.py:36; frontend_helpers.py:77,112,125,155,211 (+1); test_connection_limits.py:135,328,329,407; test_dnswire.py:116; test_dot.py:260,329; test_frontend_e2e.py:144,181,189,221,222 (+1); test_hostile.py:124,270; test_integration_unbound.py:326,385,539,552; test_no_module.py:115,140,170,277,288 (+1); test_safesearch.py:67,68,78,186,238; test_unbound_shim.py:226,252,260,309,311; test_upstream_observer.py:434; pfb_unbound.py:1255,1256,1257,1261,1286 (+26); pfblockerng.inc:3969,4253,6115,6145,6407 (+3); unboundmodule.py:103,139,284,297,313 (+7); test_smoke_dns_proxy.py:33,35,398,443,444 (+20) |
| 270 | field write | `self.authority` | `DNSMessage.__init__` | dnswire.py:111,280,307,330,337; pfb_dns_proxy.py:88,260; unbound_shim.py:238,242,243,256,279; frontend_helpers.py:95,97; test_dnswire.py:36,53,71,116; test_frontend_e2e.py:90,91,122,299; test_unbound_shim.py:241,312; pfb_unbound.py:247,254,258,362,368 (+8); pfblockerng.inc:329,2754,2755,2772,2775 (+12); unboundmodule.py:438,441 |
| 271 | field write | `self.additional` | `DNSMessage.__init__` | dnswire.py:112,280,308,330; pfb_dns_proxy.py:88,246,253,259,260 (+1); unbound_shim.py:239,242,243,255,256 (+1); frontend_helpers.py:40,41,93,94,97; test_dnswire.py:53,112,113; test_frontend_e2e.py:101; test_integration_unbound.py:640; test_safesearch.py:154,160,165; test_unbound_shim.py:274,289,291,312; pfb_unbound.py:453; pfblockerng.inc:10720,12806; pfblockerng.sh:82; unboundmodule.py:438,442 |
| 273 | function | `set_return_msg` | `DNSMessage` | test_safesearch.py:239; test_unbound_shim.py:227,242,253,261,310; pfb_unbound.py:7302,7369,7421,7463,7503 (+1); unboundmodule.py:97,361,419,446 |
| 273 | parameter | `qstate` | `DNSMessage.set_return_msg` | Bound in this function; direct calls indexed on its declaration |
| 275 | Try | `Try` | `DNSMessage.set_return_msg` | unbound_shim.py:273; test_safesearch.py:239; test_unbound_shim.py:227,242,253,261,310; pfb_unbound.py:7302,7369,7421,7463,7503 (+1); unboundmodule.py:97,361,419,446 |
| 281 | ExceptHandler | `ValueError` | `DNSMessage.set_return_msg` | unbound_shim.py:273; test_safesearch.py:239; test_unbound_shim.py:227,242,253,261,310; pfb_unbound.py:7302,7369,7421,7463,7503 (+1); unboundmodule.py:97,361,419,446 |
| 284 | field write | `qstate.return_msg` | `DNSMessage.set_return_msg` | pfb_dns_proxy.py:369,371,373,381,393 (+2); unbound_shim.py:274,330; test_unbound_shim.py:212,224,228,229,235 (+5); test_upstream_observer.py:159,162; pfb_unbound.py:2666,2667,2733,2734,2735 (+17); unboundmodule.py:136,295,360,447,450 (+3) |
| 292 | type | `ReplyAddr` | `<module>` | unbound_shim.py:299,335 |
| 293 | field | `addr` | `ReplyAddr` | pfb_dns_proxy.py:565,573,575,578,584 (+2); pfb_upstream_observer.py:85; frontend_helpers.py:228,232,239; test_frontend_e2e.py:116,124; test_hostile.py:142,343,346; test_no_module.py:66; test_proxyv2.py:10; test_unbound_shim.py:136,206; pfb_unbound.py:1472,1476,2696,2711,2712 (+3); pfblockerng.inc:10619,10620,14354,14357,14361; test_smoke_dns_proxy.py:899,902,907 |
| 294 | field | `port` | `ReplyAddr` | pfb_dns_proxy.py:3,10,21,37,42 (+17); pfsense_dot.py:4,30,84,86; frontend_helpers.py:45,50,58,59,60 (+14); test_connection_limits.py:196,229,323; test_dot.py:61,71,137,222,224 (+6); test_frontend_e2e.py:387,394,396,407,436 (+1); test_hostile.py:155,282; test_integration_unbound.py:71,72,81,82,157 (+13); test_listen_errors.py:31,39,101,122,134 (+7); test_no_module.py:128,161,178,205,256 (+2); test_privilege_drop.py:2,92,220,224,226 (+3); test_proxyv2.py:10; test_safesearch.py:270; test_unbound_clause_shape.py:3,4,6,35,62 (+5); test_unbound_shim.py:136; test_upstream_observer.py:392; pfblockerng.inc:692,743,744,752,753 (+113); pfblockerng.sh:388; test_smoke_dns_proxy.py:3,22,24,94,102 (+19); DnsProxyResolverMoveTest.php:10,11,12,31,89 (+52) |
| 298 | type | `MeshReply` | `<module>` | unbound_shim.py:300,305,335 |
| 299 | field | `query_reply` | `MeshReply` | pfb_upstream_observer.py:85; unbound_shim.py:353; test_unbound_shim.py:206; pfb_unbound.py:2695,2696,3908 |
| 300 | field | `next` | `MeshReply` | pfb_dns_proxy.py:246; pfsense_dot.py:78; test_connection_limits.py:109,342; test_frontend_e2e.py:59; test_integration_unbound.py:251; test_unbound_shim.py:207; test_upstream_observer.py:188; pfb_unbound.py:925,973,1854,2617,2698 (+10); pfblockerng.inc:315,1474,1540,2907,3628 (+58); pfblockerng.sh:523,569,683,805,943 (+16); unboundmodule.py:129,132; test_smoke_dns_proxy.py:171,727,900 |
| 304 | type | `MeshInfo` | `<module>` | unbound_shim.py:335 |
| 305 | field | `reply_list` | `MeshInfo` | pfb_upstream_observer.py:83,85; unbound_shim.py:351,353; test_unbound_shim.py:205,206,207; pfb_unbound.py:2692,2693,2694,2695,2696 (+3) |
| 308 | type | `ExtState` | `<module>` | unbound_shim.py:332 |
| 309 | function | `__init__` | `ExtState` | pfb_dns_proxy.py:298,558,592,600,635; unbound_shim.py:155,169,233,260,327; frontend_constants.py:60,61; frontend_helpers.py:107,135,182,221,236; test_connection_limits.py:36,37,290; test_hostile.py:139,336; test_integration_unbound.py:104,156; test_no_module.py:63; pfb_unbound.py:995,1589,3421,3422,6490; unboundmodule.py:425 |
| 310 | field write | `self._states` | `ExtState.__init__` | unbound_shim.py:313,316 |
| 312 | function | `__getitem__` | `ExtState` | unbound_shim.py:148,150,151; pfb_unbound.py:6502; unboundmodule.py:337 |
| 312 | parameter | `module_id` | `ExtState.__getitem__` | Bound in this function; direct calls indexed on its declaration |
| 315 | function | `__setitem__` | `ExtState` | pfb_unbound.py:6507; unboundmodule.py:339 |
| 315 | parameter | `module_id` | `ExtState.__setitem__` | Bound in this function; direct calls indexed on its declaration |
| 315 | parameter | `state` | `ExtState.__setitem__` | Bound in this function; direct calls indexed on its declaration |
| 319 | type | `module_env` | `<module>` | pfb_dns_proxy.py:121; unbound_shim.py:407; test_unbound_shim.py:88,132,146,162,175; test_upstream_observer.py:97,106,130,139,316; pfb_unbound.py:98,1526; unboundmodule.py:342,368 |
| 322 | field | `cfg` | `module_env` | pfb_unbound.py:1672,1674,1675,4243,5223 (+46); unboundmodule.py:345,348 |
| 323 | field | `worker` | `module_env` | pfb_unbound.py:142,411,509,517,518 (+15); pfblockerng.inc:20967; unboundmodule.py:349 |
| 326 | type | `module_qstate` | `<module>` | pfb_dns_proxy.py:267,289,321,353,384 (+1); unbound_shim.py:346,358,408; test_unbound_shim.py:50; test_upstream_observer.py:78,81; pfb_unbound.py:99,1479,2662,2688,2720 (+14); unboundmodule.py:293,324,354,466 |
| 327 | function | `__init__` | `module_qstate` | pfb_dns_proxy.py:298,558,592,600,635; unbound_shim.py:155,169,233,260,309; frontend_constants.py:60,61; frontend_helpers.py:107,135,182,221,236; test_connection_limits.py:36,37,290; test_hostile.py:139,336; test_integration_unbound.py:104,156; test_no_module.py:63; pfb_unbound.py:995,1589,3421,3422,6490; unboundmodule.py:425 |
| 327 | parameter | `qinfo` | `module_qstate.__init__` | Bound in this function; direct calls indexed on its declaration |
| 327 | parameter | `client_ip` | `module_qstate.__init__` | Bound in this function; direct calls indexed on its declaration |
| 327 | parameter | `client_port` | `module_qstate.__init__` | Bound in this function; direct calls indexed on its declaration |
| 327 | parameter | `query_flags` | `module_qstate.__init__` | Bound in this function; direct calls indexed on its declaration |
| 328 | field write | `self.qinfo` | `module_qstate.__init__` | pfb_dns_proxy.py:288,289,291,398,402; pfb_upstream_observer.py:86,87; unbound_shim.py:110,114,231,235,241 (+4); test_frontend_e2e.py:115,117; test_hostile.py:311; test_safesearch.py:88,89,92,93,237 (+1); test_unbound_shim.py:116,127,129,135,195 (+6); test_upstream_observer.py:141; pfb_unbound.py:2665,2666,2667,2676,2679 (+43); unboundmodule.py:190,271,294,317,325 (+4) |
| 329 | field write | `self.query_flags` | `module_qstate.__init__` | unbound_shim.py:261,266,283,327; unboundmodule.py:366 |
| 330 | field write | `self.return_msg` | `module_qstate.__init__` | pfb_dns_proxy.py:369,371,373,381,393 (+2); unbound_shim.py:274,284; test_unbound_shim.py:212,224,228,229,235 (+5); test_upstream_observer.py:159,162; pfb_unbound.py:2666,2667,2733,2734,2735 (+17); unboundmodule.py:136,295,360,447,450 (+3) |
| 331 | field write | `self.return_rcode` | `module_qstate.__init__` | pfb_dns_proxy.py:366,370,373,381,408; test_frontend_e2e.py:293; test_unbound_shim.py:212; test_upstream_observer.py:159,162; pfb_unbound.py:3569,3570,7305,7344,7425 (+5); unboundmodule.py:362,420 |
| 332 | field write | `self.ext_state` | `module_qstate.__init__` | pfb_dns_proxy.py:325; pfb_upstream_observer.py:72,74,76; test_frontend_e2e.py:267,278,294,304; test_safesearch.py:235,240,254; test_unbound_shim.py:214,215,216; test_upstream_observer.py:161; pfb_unbound.py:7303,7308,7351,7360,7370 (+15); unboundmodule.py:124,363 |
| 333 | field write | `self.no_cache_store` | `module_qstate.__init__` | test_unbound_shim.py:212; test_upstream_observer.py:159,162; pfb_unbound.py:7353,7382,7520,7627,7667 (+1) |
| 334 | field write | `self.edns_opts_back_in_iter` | `module_qstate.__init__` | pfb_dns_proxy.py:290; pfb_upstream_observer.py:89; unbound_shim.py:340,360; test_unbound_shim.py:185,187,188,213; test_upstream_observer.py:82; pfb_unbound.py:3892,3898 |
| 335 | field write | `self.mesh_info` | `module_qstate.__init__` | pfb_upstream_observer.py:83; unbound_shim.py:351,353; test_unbound_shim.py:205; pfb_unbound.py:2692,2693,3904,3906 |
| 339 | type | `EdnsOpt` | `<module>` | pfb_dns_proxy.py:287; test_unbound_shim.py:187; test_upstream_observer.py:82 |
| 342 | field | `code` | `EdnsOpt` | dnswire.py:378,380; pfb_dns_proxy.py:284; pfb_upstream_observer.py:12,16,89; unbound_shim.py:340; conftest.py:22; frontend_helpers.py:77,91; test_frontend_e2e.py:159; test_hostile.py:38,203; test_integration_unbound.py:643,644; test_unbound_shim.py:185,188; test_upstream_observer.py:49,82,259,260; pfb_unbound.py:651,1765,2371,2412,2530 (+7); pfblockerng.inc:79,331,464,1212,2345 (+23); pfblockerng.sh:329,413,441,880,1717 (+2); pyproject.toml:54 |
| 343 | field | `data` | `EdnsOpt` | dnswire.py:198,210,212,216,218 (+18); pfb_dns_proxy.py:96,267,271,284,286 (+11); pfb_upstream_observer.py:16,89; unbound_shim.py:136,213,214,215,222 (+4); dot_helpers.py:49,50; frontend_helpers.py:154,155,173,175,176 (+4); test_hostile.py:142,143,343,345; test_integration_unbound.py:641,642,643,645,646; test_no_module.py:66,67; test_unbound_shim.py:185,188,233,234,284 (+3); test_upstream_observer.py:82,261,262,263,285; pfb_unbound.py:630,708,711,713,797 (+33); pfblockerng.inc:459,474,475,1601,1636 (+160); pfblockerng.sh:174,209,593,595,613 (+13); unboundmodule.py:181,276,374,392,456; test_smoke_dns_proxy.py:950 |
| 346 | function | `fire_reply_callback` | `<module>` | pfb_dns_proxy.py:411; test_unbound_shim.py:134,147,152 |
| 346 | parameter | `kind` | `fire_reply_callback` | Bound in this function; direct calls indexed on its declaration |
| 346 | parameter | `qstate` | `fire_reply_callback` | Bound in this function; direct calls indexed on its declaration |
| 346 | parameter | `rep` | `fire_reply_callback` | Bound in this function; direct calls indexed on its declaration |
| 346 | parameter | `rcode` | `fire_reply_callback` | Bound in this function; direct calls indexed on its declaration |
| 349 | If | `callback is None` | `fire_reply_callback` | pfb_dns_proxy.py:411; unbound_shim.py:346; test_unbound_shim.py:134,147,152 |
| 352 | Try | `Try` | `fire_reply_callback` | pfb_dns_proxy.py:411; unbound_shim.py:346; test_unbound_shim.py:134,147,152 |
| 354 | ExceptHandler | `Exception` | `fire_reply_callback` | pfb_dns_proxy.py:411; unbound_shim.py:346; test_unbound_shim.py:134,147,152 |
| 358 | function | `fire_query_response` | `<module>` | pfb_dns_proxy.py:431; unbound_shim.py:9; test_unbound_shim.py:164,176,181 |
| 358 | parameter | `qstate` | `fire_query_response` | Bound in this function; direct calls indexed on its declaration |
| 358 | parameter | `response` | `fire_query_response` | Bound in this function; direct calls indexed on its declaration |
| 362 | If | `callback is None` | `fire_query_response` | pfb_dns_proxy.py:431; unbound_shim.py:9,358; test_unbound_shim.py:164,176,181 |
| 364 | Try | `Try` | `fire_query_response` | pfb_dns_proxy.py:431; unbound_shim.py:9,358; test_unbound_shim.py:164,176,181 |
| 366 | ExceptHandler | `Exception` | `fire_query_response` | pfb_dns_proxy.py:431; unbound_shim.py:9,358; test_unbound_shim.py:164,176,181 |
| 372 | binding | `__all__` | `<module>` | unbound_shim.py:444,446; test_unbound_shim.py:59; test_upstream_observer.py:57; conftest.py:18; unboundmodule.py:21 |
| 424 | binding | `_MISSING` | `<module>` | unbound_shim.py:444,470 |
| 428 | type | `_Saved` | `<module>` | unbound_shim.py:434,443 |
| 429 | field | `builtins` | `_Saved` | unbound_shim.py:3,15,444,447,464 (+4); test_safesearch.py:11,84,95,96; test_unbound_shim.py:6,322,327,328,336 (+5); conftest.py:1,10,19; unboundmodule.py:10 |
| 430 | field | `module` | `_Saved` | pfb_dns_proxy.py:19,22,25,27,33 (+34); pfb_upstream_observer.py:12; unbound_shim.py:4,56,158,320,360 (+6); conftest.py:8,22,44,46,48 (+5); frontend_constants.py:37,58,79; hang_guard.py:5; test_connection_limits.py:196,229,256,276,301 (+4); test_dnswire.py:142; test_dot.py:231,232,233,276; test_frontend_e2e.py:50,62,136,257,259 (+17); test_hostile.py:78,155,194,222,282 (+3); test_integration_unbound.py:74,77,206,208,212 (+7); test_listen_errors.py:47,52,56,57,58 (+1); test_no_module.py:3,37,44,53,54 (+9); test_privilege_drop.py:76,77,78,125,152 (+4); test_safesearch.py:3,4,83,84,101 (+7); test_unbound_shim.py:29,37,38,39,107 (+5); test_upstream_observer.py:6,38,43,51,56 (+22); pfb_unbound.py:48,402,596,670,681 (+31); pfblockerng.inc:886,1349,2493,3555,4108 (+45); pfblockerng.sh:392; pfb_python.sh:8; unboundmodule.py:4,11,115,119,120 (+9); test_smoke_dns_proxy.py:6,20,38,104,112 (+17); pyproject.toml:161,204 |
| 431 | field | `module_dir` | `_Saved` | pfb_dns_proxy.py:114,115,119,736; unbound_shim.py:437,438,442,444,448 (+5); conftest.py:21,38,41,44,54 (+5); test_dot.py:217,226,241,301,309; test_frontend_e2e.py:353,356,359,394,471 (+2); test_listen_errors.py:51,52,60,111,115 (+8); test_no_module.py:232,233,243,289,292 (+4); test_privilege_drop.py:50,80,93,211,213 (+3); test_upstream_observer.py:377,378,386,391,392 (+9) |
| 434 | binding | `_saved` | `<module>` | unbound_shim.py:439,440,443,465,466 |
| 437 | function | `install` | `<module>` | pfb_dns_proxy.py:119; unbound_shim.py:3,370,464; test_integration_unbound.py:46; test_unbound_shim.py:315,331,352; pfb_unbound.py:2179,2332,3064,6245; pfblockerng.inc:69,73,132,151,157 (+85); pfblockerng.sh:303,322,1879,2255; pyproject.toml:30,31,89,118 |
| 437 | parameter | `module_dir` | `install` | Bound in this function; direct calls indexed on its declaration |
| 440 | If | `_saved is not None` | `install` | pfb_dns_proxy.py:119; unbound_shim.py:3,370,437,464; test_integration_unbound.py:46; test_unbound_shim.py:315,331,352; pfb_unbound.py:2179,2332,3064,6245; pfblockerng.inc:69,73,132,151,157 (+85); pfblockerng.sh:303,322,1879,2255; pyproject.toml:30,31,89,118 |
| 446 | For | `__all__` | `install` | pfb_dns_proxy.py:119; unbound_shim.py:3,370,437,464; test_integration_unbound.py:46; test_unbound_shim.py:315,331,352; pfb_unbound.py:2179,2332,3064,6245; pfblockerng.inc:69,73,132,151,157 (+85); pfblockerng.sh:303,322,1879,2255; pyproject.toml:30,31,89,118 |
| 450 | Try | `Try` | `install` | pfb_dns_proxy.py:119; unbound_shim.py:3,370,437,464; test_integration_unbound.py:46; test_unbound_shim.py:315,331,352; pfb_unbound.py:2179,2332,3064,6245; pfblockerng.inc:69,73,132,151,157 (+85); pfblockerng.sh:303,322,1879,2255; pyproject.toml:30,31,89,118 |
| 452 | If | `spec is None or spec.loader is None` | `install` | pfb_dns_proxy.py:119; unbound_shim.py:3,370,437,464; test_integration_unbound.py:46; test_unbound_shim.py:315,331,352; pfb_unbound.py:2179,2332,3064,6245; pfblockerng.inc:69,73,132,151,157 (+85); pfblockerng.sh:303,322,1879,2255; pyproject.toml:30,31,89,118 |
| 457 | ExceptHandler | `BaseException` | `install` | pfb_dns_proxy.py:119; unbound_shim.py:3,370,437,464; test_integration_unbound.py:46; test_unbound_shim.py:315,331,352; pfb_unbound.py:2179,2332,3064,6245; pfblockerng.inc:69,73,132,151,157 (+85); pfblockerng.sh:303,322,1879,2255; pyproject.toml:30,31,89,118 |
| 463 | function | `uninstall` | `<module>` | pfb_dns_proxy.py:124,134; unbound_shim.py:441,458; test_safesearch.py:84; test_unbound_shim.py:315,339; pfblockerng.inc:598,3800,5580,7024,7036 (+24) |
| 467 | If | `saved is None` | `uninstall` | pfb_dns_proxy.py:124,134; unbound_shim.py:441,458,463; test_safesearch.py:84; test_unbound_shim.py:315,339; pfblockerng.inc:598,3800,5580,7024,7036 (+24) |
| 469 | For | `saved.builtins.items()` | `uninstall` | pfb_dns_proxy.py:124,134; unbound_shim.py:441,458,463; test_safesearch.py:84; test_unbound_shim.py:315,339; pfblockerng.inc:598,3800,5580,7024,7036 (+24) |
| 470 | If | `value is _MISSING` | `uninstall` | pfb_dns_proxy.py:124,134; unbound_shim.py:441,458,463; test_safesearch.py:84; test_unbound_shim.py:315,339; pfblockerng.inc:598,3800,5580,7024,7036 (+24) |
| 471 | If | `hasattr(builtins, name)` | `uninstall` | pfb_dns_proxy.py:124,134; unbound_shim.py:441,458,463; test_safesearch.py:84; test_unbound_shim.py:315,339; pfblockerng.inc:598,3800,5580,7024,7036 (+24) |
| 475 | If | `saved.module is None` | `uninstall` | pfb_dns_proxy.py:124,134; unbound_shim.py:441,458,463; test_safesearch.py:84; test_unbound_shim.py:315,339; pfblockerng.inc:598,3800,5580,7024,7036 (+24) |
| 479 | If | `saved.module_dir in sys.path` | `uninstall` | pfb_dns_proxy.py:124,134; unbound_shim.py:441,458,463; test_safesearch.py:84; test_unbound_shim.py:315,339; pfblockerng.inc:598,3800,5580,7024,7036 (+24) |

### tests/dns_proxy/conftest.py

| Line | Unit | Name or guard | Owner | Search consumers |
|---|---|---|---|---|
| 21 | function | `module_dir` | `<module>` | pfb_dns_proxy.py:114,115,119,736; unbound_shim.py:431,437,438,442,444 (+6); conftest.py:38,41,44,54,56 (+4); test_dot.py:217,226,241,301,309; test_frontend_e2e.py:353,356,359,394,471 (+2); test_listen_errors.py:51,52,60,111,115 (+8); test_no_module.py:232,233,243,289,292 (+4); test_privilege_drop.py:50,80,93,211,213 (+3); test_upstream_observer.py:377,378,386,391,392 (+9) |
| 21 | parameter | `tmp_path` | `module_dir` | Bound in this function; direct calls indexed on its declaration |
| 23 | For | `('pfb_unbound.py', 'pfb_dnsbl_regex_rules.py')` | `module_dir` | pfb_dns_proxy.py:114,115,119,736; unbound_shim.py:431,437,438,442,444 (+6); conftest.py:21,38,41,44,54 (+5); test_dot.py:217,226,241,301,309; test_frontend_e2e.py:353,356,359,394,471 (+2); test_listen_errors.py:51,52,60,111,115 (+8); test_no_module.py:232,233,243,289,292 (+4); test_privilege_drop.py:50,80,93,211,213 (+3); test_upstream_observer.py:377,378,386,391,392 (+9) |
| 38 | function | `booted` | `<module>` | pfb_dns_proxy.py:25; conftest.py:55,60,61,62,67 (+7); test_connection_limits.py:189,196,222,229,251 (+13); test_dot.py:269,276; test_frontend_e2e.py:1,49,50,58,59 (+69); test_hostile.py:76,78,107,109,118 (+21); test_integration_unbound.py:231,234,250,251,255 (+16); test_listen_errors.py:2,52,120; test_no_module.py:75,78,80,90,233; test_safesearch.py:100,101; test_upstream_observer.py:183,184,187,188,216 (+6); test_smoke_dns_proxy.py:480 |
| 38 | parameter | `module_dir` | `booted` | Bound in this function; direct calls indexed on its declaration |
| 38 | parameter | `monkeypatch` | `booted` | Bound in this function; direct calls indexed on its declaration |
| 47 | Try | `Try` | `booted` | pfb_dns_proxy.py:25; conftest.py:38,55,60,61,62 (+8); test_connection_limits.py:189,196,222,229,251 (+13); test_dot.py:269,276; test_frontend_e2e.py:1,49,50,58,59 (+69); test_hostile.py:76,78,107,109,118 (+21); test_integration_unbound.py:231,234,250,251,255 (+16); test_listen_errors.py:2,52,120; test_no_module.py:75,78,80,90,233; test_safesearch.py:100,101; test_upstream_observer.py:183,184,187,188,216 (+6); test_smoke_dns_proxy.py:480 |
| 54 | function | `safesearch_csv` | `<module>` | conftest.py:60 |
| 54 | parameter | `module_dir` | `safesearch_csv` | Bound in this function; direct calls indexed on its declaration |
| 60 | function | `ss_booted` | `<module>` | test_integration_unbound.py:316,323,341,348; test_safesearch.py:82,85,120,123,136 (+25) |
| 60 | parameter | `safesearch_csv` | `ss_booted` | Bound in this function; direct calls indexed on its declaration |
| 60 | parameter | `booted` | `ss_booted` | Bound in this function; direct calls indexed on its declaration |
| 66 | function | `bypass_list` | `<module>` | conftest.py:73 |
| 66 | parameter | `module_dir` | `bypass_list` | Bound in this function; direct calls indexed on its declaration |
| 73 | function | `gp_booted` | `<module>` | test_integration_unbound.py:454,469,481 |
| 73 | parameter | `bypass_list` | `gp_booted` | Bound in this function; direct calls indexed on its declaration |
| 73 | parameter | `booted` | `gp_booted` | Bound in this function; direct calls indexed on its declaration |
| 79 | function | `forwarding_ini` | `<module>` | conftest.py:86 |
| 79 | parameter | `module_dir` | `forwarding_ini` | Bound in this function; direct calls indexed on its declaration |
| 86 | function | `fwd_booted` | `<module>` | test_integration_unbound.py:571,580,582,584,594 (+10); test_upstream_observer.py:192,193,194,209,210 (+23) |
| 86 | parameter | `forwarding_ini` | `fwd_booted` | Bound in this function; direct calls indexed on its declaration |
| 86 | parameter | `booted` | `fwd_booted` | Bound in this function; direct calls indexed on its declaration |
| 92 | function | `certificate` | `<module>` | pfb_dns_proxy.py:41,44; pfsense_dot.py:5,31,51,93,113; conftest.py:93; dot_helpers.py:1,3,30,95,118; test_connection_limits.py:66,67,74,75,79 (+4); test_dot.py:153,166,173,177,217 (+4); test_listen_errors.py:3,93,94,140,146 (+2); test_no_module.py:151,153; test_privilege_drop.py:52,56; pfblockerng.inc:475,476,482,489,9527 (+4); test_smoke_dns_proxy.py:12,34,238,254,405 (+4) |
| 92 | parameter | `tmp_path_factory` | `certificate` | Bound in this function; direct calls indexed on its declaration |

### tests/dns_proxy/dot_helpers.py

| Line | Unit | Name or guard | Owner | Search consumers |
|---|---|---|---|---|
| 20 | binding | `REFID` | `<module>` | dot_helpers.py:73; test_dot.py:26,50,76,85,87 (+10); test_listen_errors.py:25,96; test_privilege_drop.py:29,58; test_smoke_dns_proxy.py:256,260 |
| 23 | function | `free_port` | `<module>` | test_dot.py:32,222; test_no_module.py:23,311; test_privilege_drop.py:29,59,213,260 |
| 29 | function | `make_certificate` | `<module>` | conftest.py:94,96; test_dot.py:33,192,305; test_integration_unbound.py:26,356,415 |
| 29 | parameter | `directory` | `make_certificate` | Bound in this function; direct calls indexed on its declaration |
| 29 | parameter | `name` | `make_certificate` | Bound in this function; direct calls indexed on its declaration |
| 29 | parameter | `passphrase` | `make_certificate` | Bound in this function; direct calls indexed on its declaration |
| 34 | If | `shutil.which('openssl') is None` | `make_certificate` | conftest.py:94,96; dot_helpers.py:29; test_dot.py:33,192,305; test_integration_unbound.py:26,356,415 |
| 37 | IfExp | `passphrase` | `make_certificate` | conftest.py:94,96; dot_helpers.py:29; test_dot.py:33,192,305; test_integration_unbound.py:26,356,415 |
| 49 | function | `b64` | `<module>` | test_dot.py:27,44,50,76,77 (+12); test_integration_unbound.py:26,360,419; test_listen_errors.py:25,96; test_privilege_drop.py:29,58 |
| 49 | parameter | `data` | `b64` | Bound in this function; direct calls indexed on its declaration |
| 53 | function | `cert_element` | `<module>` | test_dot.py:29,44,50,76,85 (+10); test_integration_unbound.py:26,360,419; test_listen_errors.py:25,96; test_privilege_drop.py:29,58 |
| 53 | parameter | `refid` | `cert_element` | Bound in this function; direct calls indexed on its declaration |
| 53 | parameter | `crt` | `cert_element` | Bound in this function; direct calls indexed on its declaration |
| 53 | parameter | `prv` | `cert_element` | Bound in this function; direct calls indexed on its declaration |
| 53 | parameter | `caref` | `cert_element` | Bound in this function; direct calls indexed on its declaration |
| 56 | IfExp | `caref` | `cert_element` | dot_helpers.py:53; test_dot.py:29,44,50,76,85 (+10); test_integration_unbound.py:26,360,419; test_listen_errors.py:25,96; test_privilege_drop.py:29,58 |
| 57 | IfExp | `crt is not None` | `cert_element` | dot_helpers.py:53; test_dot.py:29,44,50,76,85 (+10); test_integration_unbound.py:26,360,419; test_listen_errors.py:25,96; test_privilege_drop.py:29,58 |
| 58 | IfExp | `prv is not None` | `cert_element` | dot_helpers.py:53; test_dot.py:29,44,50,76,85 (+10); test_integration_unbound.py:26,360,419; test_listen_errors.py:25,96; test_privilege_drop.py:29,58 |
| 62 | function | `ca_element` | `<module>` | test_dot.py:28,77,78,85,110 |
| 62 | parameter | `refid` | `ca_element` | Bound in this function; direct calls indexed on its declaration |
| 62 | parameter | `crt` | `ca_element` | Bound in this function; direct calls indexed on its declaration |
| 62 | parameter | `caref` | `ca_element` | Bound in this function; direct calls indexed on its declaration |
| 65 | IfExp | `caref` | `ca_element` | dot_helpers.py:62; test_dot.py:28,77,78,85,110 |
| 70 | function | `config_xml` | `<module>` | test_dot.py:30,52; test_integration_unbound.py:26,360,419; test_listen_errors.py:25,96,189; test_privilege_drop.py:29,59 |
| 72 | parameter | `enablessl` | `config_xml` | Bound in this function; direct calls indexed on its declaration |
| 73 | parameter | `certref` | `config_xml` | Bound in this function; direct calls indexed on its declaration |
| 74 | parameter | `tlsport` | `config_xml` | Bound in this function; direct calls indexed on its declaration |
| 75 | parameter | `entries` | `config_xml` | Bound in this function; direct calls indexed on its declaration |
| 76 | parameter | `unbound` | `config_xml` | Bound in this function; direct calls indexed on its declaration |
| 80 | IfExp | `enablessl` | `config_xml` | dot_helpers.py:70; test_dot.py:30,52; test_integration_unbound.py:26,360,419; test_listen_errors.py:25,96,189; test_privilege_drop.py:29,59 |
| 81 | IfExp | `certref is not None` | `config_xml` | dot_helpers.py:70; test_dot.py:30,52; test_integration_unbound.py:26,360,419; test_listen_errors.py:25,96,189; test_privilege_drop.py:29,59 |
| 82 | IfExp | `tlsport is not None` | `config_xml` | dot_helpers.py:70; test_dot.py:30,52; test_integration_unbound.py:26,360,419; test_listen_errors.py:25,96,189; test_privilege_drop.py:29,59 |
| 83 | IfExp | `unbound` | `config_xml` | dot_helpers.py:70; test_dot.py:30,52; test_integration_unbound.py:26,360,419; test_listen_errors.py:25,96,189; test_privilege_drop.py:29,59 |
| 87 | function | `dot_exchange` | `<module>` | test_connection_limits.py:25,400; test_dot.py:31,248,250,281; test_integration_unbound.py:26,368,369,427; test_no_module.py:23,164 |
| 88 | parameter | `server` | `dot_exchange` | Bound in this function; direct calls indexed on its declaration |
| 89 | parameter | `wire` | `dot_exchange` | Bound in this function; direct calls indexed on its declaration |
| 90 | parameter | `trust` | `dot_exchange` | Bound in this function; direct calls indexed on its declaration |
| 92 | parameter | `source` | `dot_exchange` | Bound in this function; direct calls indexed on its declaration |
| 93 | parameter | `max_version` | `dot_exchange` | Bound in this function; direct calls indexed on its declaration |
| 100 | If | `max_version is not None` | `dot_exchange` | dot_helpers.py:87; test_connection_limits.py:25,400; test_dot.py:31,248,250,281; test_integration_unbound.py:26,368,369,427; test_no_module.py:23,164 |
| 105 | Try | `Try` | `dot_exchange` | dot_helpers.py:87; test_connection_limits.py:25,400; test_dot.py:31,248,250,281; test_integration_unbound.py:26,368,369,427; test_no_module.py:23,164 |
| 115 | function | `open_dot` | `<module>` | test_connection_limits.py:25,62 |
| 116 | parameter | `server` | `open_dot` | Bound in this function; direct calls indexed on its declaration |
| 116 | parameter | `trust` | `open_dot` | Bound in this function; direct calls indexed on its declaration |
| 116 | parameter | `source` | `open_dot` | Bound in this function; direct calls indexed on its declaration |

### tests/dns_proxy/frontend_constants.py

| Line | Unit | Name or guard | Owner | Search consumers |
|---|---|---|---|---|
| 11 | binding | `REPO_ROOT` | `<module>` | frontend_constants.py:12; test_unbound_shim.py:18,21 |
| 12 | binding | `SHIPPED_DIR` | `<module>` | conftest.py:14,24; frontend_constants.py:13; test_privilege_drop.py:30,185; test_unbound_shim.py:18,20 |
| 13 | binding | `PROTO_DIR` | `<module>` | conftest.py:14,17; frontend_helpers.py:24,329; test_dot.py:35,308; test_integration_unbound.py:27,187; test_listen_errors.py:26,219; test_privilege_drop.py:30,133,212; test_upstream_observer.py:29,32 |
| 15 | binding | `DNSBL_IPV4` | `<module>` | frontend_constants.py:28; test_dot.py:35,42; test_frontend_e2e.py:23,35; test_integration_unbound.py:27,53; test_listen_errors.py:26,34; test_no_module.py:24,38; test_safesearch.py:21,35 |
| 16 | binding | `DNSBL_IPV6` | `<module>` | frontend_constants.py:29; test_frontend_e2e.py:23,82 |
| 17 | binding | `BLOCKED` | `<module>` | test_connection_limits.py:26,263,279,372,400; test_dot.py:35,248,258,281; test_frontend_e2e.py:23,67,75,80,88 (+7); test_hostile.py:24,120,228; test_integration_unbound.py:27,61,260,265,368 (+18); test_listen_errors.py:26,80; test_no_module.py:24,41,47,124,157 (+3); test_privilege_drop.py:30,188,230,263 |
| 18 | binding | `ALLOWED` | `<module>` | test_connection_limits.py:26,29,87,164; test_dot.py:35,43,250,260; test_frontend_e2e.py:23,37,141,145,166 (+16); test_hostile.py:24,37,164,198,288 (+3); test_integration_unbound.py:27,59,261,266,267 (+11); test_no_module.py:24,42,99,115,183 (+2) |
| 21 | binding | `INI` | `<module>` | conftest.py:14,33; test_no_module.py:45; test_privilege_drop.py:30,192; pfblockerng.inc:4902,12024 |
| 38 | binding | `SAFESEARCH_CSV` | `<module>` | conftest.py:14,56,61; test_integration_unbound.py:62 |
| 49 | binding | `BYPASSED_CLIENT` | `<module>` | conftest.py:67,74; frontend_constants.py:53; test_integration_unbound.py:27,460,474 |
| 50 | binding | `FILTERED_CLIENT` | `<module>` | test_integration_unbound.py:27,460,473,481 |
| 51 | binding | `GP_BYPASS_INI` | `<module>` | conftest.py:14,69 |
| 57 | type | `LogFeed` | `<module>` | conftest.py:14,45; frontend_constants.py:80 |
| 60 | function | `__init__` | `LogFeed` | pfb_dns_proxy.py:298,558,592,600,635; unbound_shim.py:155,169,233,260,309 (+1); frontend_constants.py:61; frontend_helpers.py:107,135,182,221,236; test_connection_limits.py:36,37,290; test_hostile.py:139,336; test_integration_unbound.py:104,156; test_no_module.py:63; pfb_unbound.py:995,1589,3421,3422,6490; unboundmodule.py:425 |
| 62 | field write | `self._cond` | `LogFeed.__init__` | frontend_constants.py:65,67,71,72; test_integration_unbound.py:106,119,121,124,129 (+1) |
| 64 | function | `append` | `LogFeed` | dnswire.py:135,137,139,166,175 (+6); pfb_dns_proxy.py:214,218,236,287,480 (+3); pfsense_dot.py:57,109; unbound_shim.py:208,213,214,221,226; conftest.py:46; frontend_constants.py:66; frontend_helpers.py:50,113,158,208,230 (+1); test_connection_limits.py:192,225,236; test_dot.py:162,203,325; test_frontend_e2e.py:116,196,318,445,481; test_hostile.py:143,150,184,185,268 (+2); test_integration_unbound.py:120,645; test_no_module.py:67,85,238; test_privilege_drop.py:64,70,75,222; test_safesearch.py:76,89,93,238; test_unbound_shim.py:226,241,252,260,309; test_upstream_observer.py:138; pfb_unbound.py:202,235,237,239,255 (+42); pfblockerng.inc:308,1472,1488,1499,4770 (+9); pfblockerng.sh:133,1176,1360,1798; unboundmodule.py:418,444; test_smoke_dns_proxy.py:403 |
| 64 | parameter | `item` | `LogFeed.append` | Bound in this function; direct calls indexed on its declaration |
| 69 | function | `wait_for` | `LogFeed` | pfb_dns_proxy.py:539,540,546,625,647 (+2); dot_helpers.py:102,108,109,120; frontend_constants.py:72; frontend_helpers.py:255,264,268,269,289 (+2); test_connection_limits.py:63,91,92,99,119 (+4); test_dot.py:247,254; test_frontend_e2e.py:444,445,495,499; test_hostile.py:230,231,290,291; test_integration_unbound.py:127,130,198,267,287 (+9); test_listen_errors.py:84; test_no_module.py:184,187,214,271; test_privilege_drop.py:100,103; test_unbound_clause_shape.py:101; test_upstream_observer.py:305,410 |
| 69 | parameter | `done` | `LogFeed.wait_for` | Bound in this function; direct calls indexed on its declaration |
| 69 | parameter | `timeout` | `LogFeed.wait_for` | Bound in this function; direct calls indexed on its declaration |
| 72 | If | `not self._cond.wait_for(lambda: done(self), timeout)` | `LogFeed.wait_for` | pfb_dns_proxy.py:539,540,546,625,647 (+2); dot_helpers.py:102,108,109,120; frontend_constants.py:69; frontend_helpers.py:255,264,268,269,289 (+2); test_connection_limits.py:63,91,92,99,119 (+4); test_dot.py:247,254; test_frontend_e2e.py:444,445,495,499; test_hostile.py:230,231,290,291; test_integration_unbound.py:127,130,198,267,287 (+9); test_listen_errors.py:84; test_no_module.py:184,187,214,271; test_privilege_drop.py:100,103; test_unbound_clause_shape.py:101; test_upstream_observer.py:305,410 |
| 78 | type | `Booted` | `<module>` | conftest.py:14,38,48,60,73 (+1); test_connection_limits.py:26,189,222,251,274 (+5); test_frontend_e2e.py:23,49,58,65,79 (+26); test_hostile.py:24,76,107,118,130 (+8); test_integration_unbound.py:27,231,250,255,273 (+12); test_no_module.py:24,75; test_safesearch.py:21,82,100,120,136 (+11); test_upstream_observer.py:29,183,187,192,209 (+10) |
| 79 | field | `module` | `Booted` | pfb_dns_proxy.py:19,22,25,27,33 (+34); pfb_upstream_observer.py:12; unbound_shim.py:4,56,158,320,360 (+7); conftest.py:8,22,44,46,48 (+5); frontend_constants.py:37,58; hang_guard.py:5; test_connection_limits.py:196,229,256,276,301 (+4); test_dnswire.py:142; test_dot.py:231,232,233,276; test_frontend_e2e.py:50,62,136,257,259 (+17); test_hostile.py:78,155,194,222,282 (+3); test_integration_unbound.py:74,77,206,208,212 (+7); test_listen_errors.py:47,52,56,57,58 (+1); test_no_module.py:3,37,44,53,54 (+9); test_privilege_drop.py:76,77,78,125,152 (+4); test_safesearch.py:3,4,83,84,101 (+7); test_unbound_shim.py:29,37,38,39,107 (+5); test_upstream_observer.py:6,38,43,51,56 (+22); pfb_unbound.py:48,402,596,670,681 (+31); pfblockerng.inc:886,1349,2493,3555,4108 (+45); pfblockerng.sh:392; pfb_python.sh:8; unboundmodule.py:4,11,115,119,120 (+9); test_smoke_dns_proxy.py:6,20,38,104,112 (+17); pyproject.toml:161,204 |
| 80 | field | `log` | `Booted` | pfb_dns_proxy.py:4,34,49,52,84 (+1); conftest.py:37,42,45,46,48; frontend_constants.py:58,70,73; test_connection_limits.py:5,176,422,429,431; test_dot.py:232; test_frontend_e2e.py:59,106,146,171,183 (+5); test_hostile.py:1; test_integration_unbound.py:91,131,251,500,565; test_listen_errors.py:1,52,57; test_no_module.py:80,90,202,233,240; test_privilege_drop.py:77,189; test_upstream_observer.py:188,229,304,305,378; pfb_unbound.py:497,631,895,1211,1361 (+76); pfblockerng.inc:277,278,280,281,282 (+315); pfblockerng.sh:151,152,153,410,545 (+115); unboundmodule.py:151,154,160,163,169 (+1); test_smoke_dns_proxy.py:12,32,33,76,80 (+25); DnsProxyResolverMoveTest.php:51,871 |

### tests/dns_proxy/frontend_helpers.py

| Line | Unit | Name or guard | Owner | Search consumers |
|---|---|---|---|---|
| 26 | binding | `WATCHDOG` | `<module>` | dot_helpers.py:18,103,108,109,121; frontend_helpers.py:255,264,268,269,289 (+4); test_connection_limits.py:27,63,91,92,99 (+14); test_dot.py:36,247,254,276,318 (+2); test_frontend_e2e.py:25,50,407,436,444 (+3); test_hostile.py:27,78,194,222,230 (+4); test_integration_unbound.py:29,130,234,365,395 (+1); test_listen_errors.py:27,74,84; test_no_module.py:26,54,128,161,178 (+6); test_privilege_drop.py:31,100,103,215,229 (+1); test_safesearch.py:23,101,270; test_upstream_observer.py:30,89,184,402,410 |
| 27 | binding | `PROXY_FIXED` | `<module>` | frontend_helpers.py:176,206; test_hostile.py:26,267 |
| 30 | function | `build_query` | `<module>` | test_connection_limits.py:27,89,164,279,400; test_dot.py:36,248,250,260,281; test_frontend_e2e.py:28,67,80,88,96 (+26); test_hostile.py:30,164,198,228,288 (+1); test_integration_unbound.py:33,260,261,278,279 (+21); test_listen_errors.py:27,80; test_no_module.py:29,47,48,49,99 (+9); test_privilege_drop.py:31,230,263; test_safesearch.py:26,123,137,148,159 (+10); test_upstream_observer.py:30,431 |
| 31 | parameter | `name` | `build_query` | Bound in this function; direct calls indexed on its declaration |
| 32 | parameter | `qtype` | `build_query` | Bound in this function; direct calls indexed on its declaration |
| 34 | parameter | `qid` | `build_query` | Bound in this function; direct calls indexed on its declaration |
| 35 | parameter | `rd` | `build_query` | Bound in this function; direct calls indexed on its declaration |
| 36 | parameter | `edns` | `build_query` | Bound in this function; direct calls indexed on its declaration |
| 37 | parameter | `do` | `build_query` | Bound in this function; direct calls indexed on its declaration |
| 40 | IfExp | `edns or do` | `build_query` | frontend_helpers.py:30; test_connection_limits.py:27,89,164,279,400; test_dot.py:36,248,250,260,281; test_frontend_e2e.py:28,67,80,88,96 (+26); test_hostile.py:30,164,198,228,288 (+1); test_integration_unbound.py:33,260,261,278,279 (+21); test_listen_errors.py:27,80; test_no_module.py:29,47,48,49,99 (+9); test_privilege_drop.py:31,230,263; test_safesearch.py:26,123,137,148,159 (+10); test_upstream_observer.py:30,431 |
| 41 | IfExp | `rd` | `build_query` | frontend_helpers.py:30; test_connection_limits.py:27,89,164,279,400; test_dot.py:36,248,250,260,281; test_frontend_e2e.py:28,67,80,88,96 (+26); test_hostile.py:30,164,198,228,288 (+1); test_integration_unbound.py:33,260,261,278,279 (+21); test_listen_errors.py:27,80; test_no_module.py:29,47,48,49,99 (+9); test_privilege_drop.py:31,230,263; test_safesearch.py:26,123,137,148,159 (+10); test_upstream_observer.py:30,431 |
| 45 | function | `_bind_strict` | `<module>` | frontend_helpers.py:60,67 |
| 45 | parameter | `listen` | `_bind_strict` | Bound in this function; direct calls indexed on its declaration |
| 45 | parameter | `port` | `_bind_strict` | Bound in this function; direct calls indexed on its declaration |
| 45 | parameter | `udp` | `_bind_strict` | Bound in this function; direct calls indexed on its declaration |
| 48 | Try | `Try` | `_bind_strict` | frontend_helpers.py:45,60,67 |
| 49 | For | `listen` | `_bind_strict` | frontend_helpers.py:45,60,67 |
| 51 | ExceptHandler | `BaseException` | `_bind_strict` | frontend_helpers.py:45,60,67 |
| 52 | For | `bound` | `_bind_strict` | frontend_helpers.py:45,60,67 |
| 58 | function | `serve_plain` | `<module>` | test_connection_limits.py:27,57,277; test_frontend_e2e.py:29,408,437,460; test_hostile.py:31,157,195,223,283 (+1); test_integration_unbound.py:36,235,396; test_no_module.py:32,129,179,206; test_safesearch.py:27,271 |
| 58 | parameter | `frontend` | `serve_plain` | Bound in this function; direct calls indexed on its declaration |
| 58 | parameter | `listen` | `serve_plain` | Bound in this function; direct calls indexed on its declaration |
| 58 | parameter | `port` | `serve_plain` | Bound in this function; direct calls indexed on its declaration |
| 63 | function | `serve_dot` | `<module>` | test_connection_limits.py:27,55,395; test_dot.py:36,277; test_integration_unbound.py:35,366,425; test_no_module.py:31,162 |
| 64 | parameter | `frontend` | `serve_dot` | Bound in this function; direct calls indexed on its declaration |
| 64 | parameter | `listen` | `serve_dot` | Bound in this function; direct calls indexed on its declaration |
| 64 | parameter | `port` | `serve_dot` | Bound in this function; direct calls indexed on its declaration |
| 64 | parameter | `context` | `serve_dot` | Bound in this function; direct calls indexed on its declaration |
| 70 | binding | `EDNS_OPTION_EDE` | `<module>` | frontend_helpers.py:91 |
| 71 | binding | `UPSTREAM_SOA` | `<module>` | frontend_helpers.py:95 |
| 75 | type | `UpstreamVerdict` | `<module>` | frontend_helpers.py:87,109; test_integration_unbound.py:32,494,499,506,507 (+20) |
| 80 | field | `rcode` | `UpstreamVerdict` | dnswire.py:115; pfb_dns_proxy.py:250,252,366,368,407 (+6); unbound_shim.py:156,346,353; frontend_helpers.py:88; test_connection_limits.py:112,207,264,284,373; test_dnswire.py:51; test_dot.py:287,333; test_frontend_e2e.py:69,89,115,116,117 (+12); test_hostile.py:112,123,175,202,299 (+2); test_integration_unbound.py:285,298,668; test_no_module.py:101,109,317; test_privilege_drop.py:266; test_safesearch.py:124,209,221,245,259; test_unbound_shim.py:127,129,135; pfb_unbound.py:2547,2555,2566,2582,3839 (+7); unboundmodule.py:190; test_smoke_dns_proxy.py:765 |
| 81 | field | `ra` | `UpstreamVerdict` | frontend_helpers.py:89; test_integration_unbound.py:506,508,530,533,539 (+1); pfb_unbound.py:3933,3936 |
| 82 | field | `aa` | `UpstreamVerdict` | frontend_helpers.py:89; test_integration_unbound.py:508,509; pfb_unbound.py:3934,3936 |
| 83 | field | `ede` | `UpstreamVerdict` | frontend_helpers.py:91; test_integration_unbound.py:494,511,514,517,519 (+11); pfb_unbound.py:2550,2560,2570,2573,3935 (+1) |
| 84 | field | `answers` | `UpstreamVerdict` | dnswire.py:110,280,306,330; pfb_dns_proxy.py:401,402; unbound_shim.py:231,256; frontend_constants.py:20; frontend_helpers.py:95,96,97,101,180; test_connection_limits.py:284; test_dnswire.py:30,53,62,68,69 (+3); test_dot.py:258,342; test_frontend_e2e.py:55,62,81,89,100 (+3); test_hostile.py:98,124,299,325,334 (+2); test_integration_unbound.py:56,162,247,299,499 (+5); test_listen_errors.py:66,81,117,120,168 (+3); test_no_module.py:37,44,142,280,294 (+1); test_privilege_drop.py:246,266; test_safesearch.py:106; test_unbound_shim.py:270,298; test_upstream_observer.py:432; pfb_unbound.py:1772,2276; pfblockerng.inc:10806,16911; test_smoke_dns_proxy.py:4,757,781,928,929 (+1) |
| 87 | function | `_upstream_reply` | `<module>` | frontend_helpers.py:118 |
| 87 | parameter | `query` | `_upstream_reply` | Bound in this function; direct calls indexed on its declaration |
| 87 | parameter | `verdict` | `_upstream_reply` | Bound in this function; direct calls indexed on its declaration |
| 89 | IfExp | `verdict.ra` | `_upstream_reply` | frontend_helpers.py:87,118 |
| 89 | IfExp | `verdict.aa` | `_upstream_reply` | frontend_helpers.py:87,118 |
| 94 | IfExp | `options or has_opt` | `_upstream_reply` | frontend_helpers.py:87,118 |
| 95 | IfExp | `verdict.answers` | `_upstream_reply` | frontend_helpers.py:87,118 |
| 100 | type | `FakeUnbound` | `<module>` | frontend_helpers.py:135,180,182; test_connection_limits.py:27,195,228,322; test_dot.py:36,238,260; test_frontend_e2e.py:3,27,66,80,87 (+22); test_hostile.py:29,80,153,281; test_integration_unbound.py:31,182; test_no_module.py:28,77,106,114,115 (+7); test_privilege_drop.py:31,90; test_safesearch.py:25,64,65,109,122 (+12) |
| 107 | function | `__init__` | `FakeUnbound` | pfb_dns_proxy.py:298,558,592,600,635; unbound_shim.py:155,169,233,260,309 (+1); frontend_constants.py:60,61; frontend_helpers.py:135,182,221,236; test_connection_limits.py:36,37,290; test_hostile.py:139,336; test_integration_unbound.py:104,156; test_no_module.py:63; pfb_unbound.py:995,1589,3421,3422,6490; unboundmodule.py:425 |
| 107 | parameter | `zone` | `FakeUnbound.__init__` | Bound in this function; direct calls indexed on its declaration |
| 108 | field write | `self.zone` | `FakeUnbound.__init__` | frontend_helpers.py:107,119,129; test_integration_unbound.py:56,57,162,386,463; pfb_unbound.py:554,797,1395,1453,2558 (+23); pfblockerng.inc:11552,14126,14128; pfblockerng.sh:174,1617 |
| 109 | field write | `self.verdicts` | `FakeUnbound.__init__` | frontend_helpers.py:103,116; test_integration_unbound.py:163,574,575,598,599 (+3); pfb_unbound.py:2504,2505,2506,2509; pfblockerng.inc:1904,2016 |
| 110 | field write | `self.queries` | `FakeUnbound.__init__` | pfb_dns_proxy.py:49,89,518,570; frontend_helpers.py:113,131,275,281,284 (+5); test_frontend_e2e.py:76,92,123,143,180 (+2); test_integration_unbound.py:218,623; test_no_module.py:79,110,117,251; test_safesearch.py:76,110,150,151,160 (+2); pfb_unbound.py:2926,2931,6455,6632,6788 (+2); pfblockerng.inc:3152,5488,13339,20614,21309 (+3); pfb_python.sh:4; test_smoke_dns_proxy.py:268,588,758,831,842 (+1) |
| 112 | function | `answer` | `FakeUnbound` | dnswire.py:337; pfb_dns_proxy.py:88,260,374,388,390 (+4); pfb_upstream_observer.py:11,20,94; pfsense_dot.py:91; unbound_shim.py:237,242,243,269,279; frontend_constants.py:36; frontend_helpers.py:77,125,155,211,232; test_connection_limits.py:135,328,329,407; test_dnswire.py:116; test_dot.py:260,329; test_frontend_e2e.py:144,181,189,221,222 (+1); test_hostile.py:124,270; test_integration_unbound.py:326,385,539,552; test_no_module.py:115,140,170,277,288 (+1); test_safesearch.py:67,68,78,186,238; test_unbound_shim.py:226,252,260,309,311; test_upstream_observer.py:434; pfb_unbound.py:1255,1256,1257,1261,1286 (+26); pfblockerng.inc:3969,4253,6115,6145,6407 (+3); unboundmodule.py:103,139,284,297,313 (+7); test_smoke_dns_proxy.py:33,35,398,443,444 (+20) |
| 112 | parameter | `wire` | `FakeUnbound.answer` | Bound in this function; direct calls indexed on its declaration |
| 117 | If | `verdict is not None` | `FakeUnbound.answer` | dnswire.py:337; pfb_dns_proxy.py:88,260,374,388,390 (+4); pfb_upstream_observer.py:11,20,94; pfsense_dot.py:91; unbound_shim.py:237,242,243,269,279; frontend_constants.py:36; frontend_helpers.py:77,112,125,155,211 (+1); test_connection_limits.py:135,328,329,407; test_dnswire.py:116; test_dot.py:260,329; test_frontend_e2e.py:144,181,189,221,222 (+1); test_hostile.py:124,270; test_integration_unbound.py:326,385,539,552; test_no_module.py:115,140,170,277,288 (+1); test_safesearch.py:67,68,78,186,238; test_unbound_shim.py:226,252,260,309,311; test_upstream_observer.py:434; pfb_unbound.py:1255,1256,1257,1261,1286 (+26); pfblockerng.inc:3969,4253,6115,6145,6407 (+3); unboundmodule.py:103,139,284,297,313 (+7); test_smoke_dns_proxy.py:33,35,398,443,444 (+20) |
| 120 | IfExp | `rrs is not None` | `FakeUnbound.answer` | dnswire.py:337; pfb_dns_proxy.py:88,260,374,388,390 (+4); pfb_upstream_observer.py:11,20,94; pfsense_dot.py:91; unbound_shim.py:237,242,243,269,279; frontend_constants.py:36; frontend_helpers.py:77,112,125,155,211 (+1); test_connection_limits.py:135,328,329,407; test_dnswire.py:116; test_dot.py:260,329; test_frontend_e2e.py:144,181,189,221,222 (+1); test_hostile.py:124,270; test_integration_unbound.py:326,385,539,552; test_no_module.py:115,140,170,277,288 (+1); test_safesearch.py:67,68,78,186,238; test_unbound_shim.py:226,252,260,309,311; test_upstream_observer.py:434; pfb_unbound.py:1255,1256,1257,1261,1286 (+26); pfblockerng.inc:3969,4253,6115,6145,6407 (+3); unboundmodule.py:103,139,284,297,313 (+7); test_smoke_dns_proxy.py:33,35,398,443,444 (+20) |
| 124 | function | `__call__` | `FakeUnbound` | pfb_dns_proxy.py:642; test_safesearch.py:74 |
| 124 | parameter | `wire` | `FakeUnbound.__call__` | Bound in this function; direct calls indexed on its declaration |
| 128 | type | `FakeAuthoritative` | `<module>` | test_integration_unbound.py:30,157,182 |
| 135 | function | `__init__` | `FakeAuthoritative` | pfb_dns_proxy.py:298,558,592,600,635; unbound_shim.py:155,169,233,260,309 (+1); frontend_constants.py:60,61; frontend_helpers.py:107,182,221,236; test_connection_limits.py:36,37,290; test_hostile.py:139,336; test_integration_unbound.py:104,156; test_no_module.py:63; pfb_unbound.py:995,1589,3421,3422,6490; unboundmodule.py:425 |
| 135 | parameter | `unbound` | `FakeAuthoritative.__init__` | Bound in this function; direct calls indexed on its declaration |
| 135 | parameter | `delay` | `FakeAuthoritative.__init__` | Bound in this function; direct calls indexed on its declaration |
| 136 | field write | `self.unbound` | `FakeAuthoritative.__init__` | pfb_dns_proxy.py:7,13,41,43,676; pfb_upstream_observer.py:18,19; pfsense_dot.py:3,4,72,73,74 (+4); conftest.py:22; dot_helpers.py:76,78,83; frontend_helpers.py:135,155,182,183,211 (+1); test_dot.py:97,98,99,144; test_frontend_e2e.py:66,68,76,87,88 (+20); test_hostile.py:270; test_integration_unbound.py:46,162,163,184,185 (+57); test_no_module.py:302; test_privilege_drop.py:41; test_safesearch.py:109,110,122,123,131 (+26); test_unbound_clause_shape.py:5,81,90,91,95 (+1); pfb_unbound.py:1606,1735,1736,1749,1756 (+5); pfblockerng.inc:299,300,302,321,322 (+149); pfblockerng.sh:370,371,372,373,397 (+3); unboundmodule.py:277,348; test_smoke_dns_proxy.py:8,23,38,91,103 (+32); DnsProxyResolverMoveTest.php:80,84,96,98,101 (+35) |
| 137 | field write | `self.delay` | `FakeAuthoritative.__init__` | frontend_helpers.py:131,135,156,157; test_integration_unbound.py:223,227; pfb_unbound.py:549,3456 |
| 138 | field write | `self.sock` | `FakeAuthoritative.__init__` | pfb_dns_proxy.py:14,32,93,195,196 (+10); pfb_upstream_observer.py:41; frontend_helpers.py:139,140,148,154,157 (+2); test_upstream_observer.py:67,68,69,328,344 (+1) |
| 140 | field write | `self.port` | `FakeAuthoritative.__init__` | pfb_dns_proxy.py:3,10,21,37,42 (+17); pfsense_dot.py:4,30,84,86; unbound_shim.py:294; frontend_helpers.py:45,50,58,59,60 (+13); test_connection_limits.py:196,229,323; test_dot.py:61,71,137,222,224 (+6); test_frontend_e2e.py:387,394,396,407,436 (+1); test_hostile.py:155,282; test_integration_unbound.py:71,72,81,82,157 (+13); test_listen_errors.py:31,39,101,122,134 (+7); test_no_module.py:128,161,178,205,256 (+2); test_privilege_drop.py:2,92,220,224,226 (+3); test_proxyv2.py:10; test_safesearch.py:270; test_unbound_clause_shape.py:3,4,6,35,62 (+5); test_unbound_shim.py:136; test_upstream_observer.py:392; pfblockerng.inc:692,743,744,752,753 (+113); pfblockerng.sh:388; test_smoke_dns_proxy.py:3,22,24,94,102 (+19); DnsProxyResolverMoveTest.php:10,11,12,31,89 (+52) |
| 141 | field write | `self._timers` | `FakeAuthoritative.__init__` | frontend_helpers.py:158,166 |
| 142 | field write | `self._wake_read` | `FakeAuthoritative.__init__` | frontend_helpers.py:149,152,169 |
| 142 | field write | `self._wake_write` | `FakeAuthoritative.__init__` | frontend_helpers.py:164,169 |
| 143 | field write | `self._thread` | `FakeAuthoritative.__init__` | frontend_helpers.py:144,165; test_integration_unbound.py:113,114,137 |
| 146 | function | `_serve` | `FakeAuthoritative` | frontend_helpers.py:143; test_listen_errors.py:65,117,131,149,168 (+1) |
| 150 | While | `True` | `FakeAuthoritative._serve` | frontend_helpers.py:143,146; test_listen_errors.py:65,117,131,149,168 (+1) |
| 151 | For | `selector.select()` | `FakeAuthoritative._serve` | frontend_helpers.py:143,146; test_listen_errors.py:65,117,131,149,168 (+1) |
| 152 | If | `key.fileobj is self._wake_read` | `FakeAuthoritative._serve` | frontend_helpers.py:143,146; test_listen_errors.py:65,117,131,149,168 (+1) |
| 156 | If | `self.delay` | `FakeAuthoritative._serve` | frontend_helpers.py:143,146; test_listen_errors.py:65,117,131,149,168 (+1) |
| 163 | function | `close` | `FakeAuthoritative` | pfb_dns_proxy.py:194,197,222,454,489 (+12); pfb_upstream_observer.py:62; dot_helpers.py:112; frontend_helpers.py:53,170,200,201,217 (+5); test_connection_limits.py:96,130,147,167,203 (+9); test_frontend_e2e.py:446; test_hostile.py:170,232,276,292,293 (+1); test_integration_unbound.py:134,194,202,203; test_no_module.py:192,194,217; test_privilege_drop.py:243; test_unbound_clause_shape.py:105; test_upstream_observer.py:69; pfb_unbound.py:739,959,984,1016,1031 (+19); pfblockerng.inc:5396,5488,5500,7437,14075 (+5); pfblockerng.sh:1329,1377,1381,1404,1435 (+1); conftest.py:37 |
| 166 | For | `self._timers` | `FakeAuthoritative.close` | pfb_dns_proxy.py:194,197,222,454,489 (+12); pfb_upstream_observer.py:62; dot_helpers.py:112; frontend_helpers.py:53,163,170,200,201 (+6); test_connection_limits.py:96,130,147,167,203 (+9); test_frontend_e2e.py:446; test_hostile.py:170,232,276,292,293 (+1); test_integration_unbound.py:134,194,202,203; test_no_module.py:192,194,217; test_privilege_drop.py:243; test_unbound_clause_shape.py:105; test_upstream_observer.py:69; pfb_unbound.py:739,959,984,1016,1031 (+19); pfblockerng.inc:5396,5488,5500,7437,14075 (+5); pfblockerng.sh:1329,1377,1381,1404,1435 (+1); conftest.py:37 |
| 169 | For | `(self.sock, self._wake_read, self._wake_write)` | `FakeAuthoritative.close` | pfb_dns_proxy.py:194,197,222,454,489 (+12); pfb_upstream_observer.py:62; dot_helpers.py:112; frontend_helpers.py:53,163,170,200,201 (+6); test_connection_limits.py:96,130,147,167,203 (+9); test_frontend_e2e.py:446; test_hostile.py:170,232,276,292,293 (+1); test_integration_unbound.py:134,194,202,203; test_no_module.py:192,194,217; test_privilege_drop.py:243; test_unbound_clause_shape.py:105; test_upstream_observer.py:69; pfb_unbound.py:739,959,984,1016,1031 (+19); pfblockerng.inc:5396,5488,5500,7437,14075 (+5); pfblockerng.sh:1329,1377,1381,1404,1435 (+1); conftest.py:37 |
| 173 | function | `split_proxy_header` | `<module>` | frontend_helpers.py:229; test_hostile.py:32,345 |
| 173 | parameter | `data` | `split_proxy_header` | Bound in this function; direct calls indexed on its declaration |
| 179 | type | `FakeProxyUpstream` | `<module>` | frontend_helpers.py:221; test_connection_limits.py:27,195,228,322; test_dot.py:36,238; test_frontend_e2e.py:26,406,435,458; test_hostile.py:28,153,262; test_no_module.py:27,127,160,177,204 (+1); test_privilege_drop.py:31,90; test_safesearch.py:24,269 |
| 182 | function | `__init__` | `FakeProxyUpstream` | pfb_dns_proxy.py:298,558,592,600,635; unbound_shim.py:155,169,233,260,309 (+1); frontend_constants.py:60,61; frontend_helpers.py:107,135,221,236; test_connection_limits.py:36,37,290; test_hostile.py:139,336; test_integration_unbound.py:104,156; test_no_module.py:63; pfb_unbound.py:995,1589,3421,3422,6490; unboundmodule.py:425 |
| 182 | parameter | `unbound` | `FakeProxyUpstream.__init__` | Bound in this function; direct calls indexed on its declaration |
| 182 | parameter | `silent` | `FakeProxyUpstream.__init__` | Bound in this function; direct calls indexed on its declaration |
| 183 | field write | `self.unbound` | `FakeProxyUpstream.__init__` | pfb_dns_proxy.py:7,13,41,43,676; pfb_upstream_observer.py:18,19; pfsense_dot.py:3,4,72,73,74 (+4); conftest.py:22; dot_helpers.py:76,78,83; frontend_helpers.py:135,136,155,182,211 (+1); test_dot.py:97,98,99,144; test_frontend_e2e.py:66,68,76,87,88 (+20); test_hostile.py:270; test_integration_unbound.py:46,162,163,184,185 (+57); test_no_module.py:302; test_privilege_drop.py:41; test_safesearch.py:109,110,122,123,131 (+26); test_unbound_clause_shape.py:5,81,90,91,95 (+1); pfb_unbound.py:1606,1735,1736,1749,1756 (+5); pfblockerng.inc:299,300,302,321,322 (+149); pfblockerng.sh:370,371,372,373,397 (+3); unboundmodule.py:277,348; test_smoke_dns_proxy.py:8,23,38,91,103 (+32); DnsProxyResolverMoveTest.php:80,84,96,98,101 (+35) |
| 184 | field write | `self.silent` | `FakeProxyUpstream.__init__` | frontend_constants.py:43; frontend_helpers.py:182,231; test_frontend_e2e.py:228,232,326,329,458; test_hostile.py:153; test_no_module.py:96,100,204,220; test_safesearch.py:52,75,199,207; pfb_unbound.py:718,2949,6013,7321,7619; pfblockerng.inc:1348,1636,4500,5502,5583 (+3); pfblockerng.sh:1045,1799,1800; unboundmodule.py:281,300; pyproject.toml:191,195 |
| 185 | field write | `self.headers` | `FakeProxyUpstream.__init__` | frontend_helpers.py:208,230; test_connection_limits.py:201,329; test_dot.py:249,251,256,262; test_frontend_e2e.py:413,416,426,447,451 (+1); test_hostile.py:168,268,294; test_no_module.py:134,143,165,169,171 (+2); test_safesearch.py:274,275,277; pfb_unbound.py:4549; pfblockerng.inc:186,216,3879,7873,7924 (+16) |
| 186 | field write | `self.port` | `FakeProxyUpstream.__init__` | pfb_dns_proxy.py:3,10,21,37,42 (+17); pfsense_dot.py:4,30,84,86; unbound_shim.py:294; frontend_helpers.py:45,50,58,59,60 (+13); test_connection_limits.py:196,229,323; test_dot.py:61,71,137,222,224 (+6); test_frontend_e2e.py:387,394,396,407,436 (+1); test_hostile.py:155,282; test_integration_unbound.py:71,72,81,82,157 (+13); test_listen_errors.py:31,39,101,122,134 (+7); test_no_module.py:128,161,178,205,256 (+2); test_privilege_drop.py:2,92,220,224,226 (+3); test_proxyv2.py:10; test_safesearch.py:270; test_unbound_clause_shape.py:3,4,6,35,62 (+5); test_unbound_shim.py:136; test_upstream_observer.py:392; pfblockerng.inc:692,743,744,752,753 (+113); pfblockerng.sh:388; test_smoke_dns_proxy.py:3,22,24,94,102 (+19); DnsProxyResolverMoveTest.php:10,11,12,31,89 (+52) |
| 187 | field write | `self._tcp` | `FakeProxyUpstream.__init__` | frontend_helpers.py:192,193,199,201,202; pfb_unbound.py:6790 |
| 188 | field write | `self._udp` | `FakeProxyUpstream.__init__` | pfb_dns_proxy.py:315,483,492; frontend_helpers.py:195,199,200 |
| 190 | function | `__aenter__` | `FakeProxyUpstream` | No further lexical hit |
| 192 | field write | `self._tcp` | `FakeProxyUpstream.__aenter__` | frontend_helpers.py:187,193,199,201,202; pfb_unbound.py:6790 |
| 193 | field write | `self.port` | `FakeProxyUpstream.__aenter__` | pfb_dns_proxy.py:3,10,21,37,42 (+17); pfsense_dot.py:4,30,84,86; unbound_shim.py:294; frontend_helpers.py:45,50,58,59,60 (+13); test_connection_limits.py:196,229,323; test_dot.py:61,71,137,222,224 (+6); test_frontend_e2e.py:387,394,396,407,436 (+1); test_hostile.py:155,282; test_integration_unbound.py:71,72,81,82,157 (+13); test_listen_errors.py:31,39,101,122,134 (+7); test_no_module.py:128,161,178,205,256 (+2); test_privilege_drop.py:2,92,220,224,226 (+3); test_proxyv2.py:10; test_safesearch.py:270; test_unbound_clause_shape.py:3,4,6,35,62 (+5); test_unbound_shim.py:136; test_upstream_observer.py:392; pfblockerng.inc:692,743,744,752,753 (+113); pfblockerng.sh:388; test_smoke_dns_proxy.py:3,22,24,94,102 (+19); DnsProxyResolverMoveTest.php:10,11,12,31,89 (+52) |
| 195 | field write | `self._udp` | `FakeProxyUpstream.__aenter__` | pfb_dns_proxy.py:315,483,492; frontend_helpers.py:188,199,200 |
| 198 | function | `__aexit__` | `FakeProxyUpstream` | No further lexical hit |
| 198 | parameter | `_exc` | `FakeProxyUpstream.__aexit__` | Bound in this function; direct calls indexed on its declaration |
| 204 | function | `_tcp_client` | `FakeProxyUpstream` | pfb_dns_proxy.py:477,515; frontend_helpers.py:192; test_connection_limits.py:40,42,306; test_hostile.py:265 |
| 204 | parameter | `reader` | `FakeProxyUpstream._tcp_client` | Bound in this function; direct calls indexed on its declaration |
| 204 | parameter | `writer` | `FakeProxyUpstream._tcp_client` | Bound in this function; direct calls indexed on its declaration |
| 205 | Try | `Try` | `FakeProxyUpstream._tcp_client` | pfb_dns_proxy.py:477,515; frontend_helpers.py:192,204; test_connection_limits.py:40,42,306; test_hostile.py:265 |
| 209 | While | `True` | `FakeProxyUpstream._tcp_client` | pfb_dns_proxy.py:477,515; frontend_helpers.py:192,204; test_connection_limits.py:40,42,306; test_hostile.py:265 |
| 214 | ExceptHandler | `asyncio.IncompleteReadError` | `FakeProxyUpstream._tcp_client` | pfb_dns_proxy.py:477,515; frontend_helpers.py:192,204; test_connection_limits.py:40,42,306; test_hostile.py:265 |
| 220 | type | `_UdpUpstream` | `<module>` | frontend_helpers.py:194 |
| 221 | function | `__init__` | `_UdpUpstream` | pfb_dns_proxy.py:298,558,592,600,635; unbound_shim.py:155,169,233,260,309 (+1); frontend_constants.py:60,61; frontend_helpers.py:107,135,182,236; test_connection_limits.py:36,37,290; test_hostile.py:139,336; test_integration_unbound.py:104,156; test_no_module.py:63; pfb_unbound.py:995,1589,3421,3422,6490; unboundmodule.py:425 |
| 221 | parameter | `owner` | `_UdpUpstream.__init__` | Bound in this function; direct calls indexed on its declaration |
| 222 | field write | `self.owner` | `_UdpUpstream.__init__` | dnswire.py:5,300; pfb_dns_proxy.py:434; unbound_shim.py:197,209,211,217,220; frontend_helpers.py:221,230,231,232; test_dnswire.py:19,20,25,29,31 (+8); test_frontend_e2e.py:155; test_hostile.py:45,46,66; pfb_unbound.py:1757,2558; pfblockerng.inc:414,6184,6816,7022,7285 (+7) |
| 223 | field write | `self.transport` | `_UdpUpstream.__init__` | pfb_dns_proxy.py:450,456,482,483,492 (+12); frontend_helpers.py:225,226,231,232,250 (+7); test_connection_limits.py:435; test_hostile.py:159,164,170,338,340 (+3); test_integration_unbound.py:452,454,459,461; test_no_module.py:208,212,213,217; pfb_unbound.py:1117,1362,1366,1702,2260 (+3); pfblockerng.inc:446,15208,22071,22760; test_smoke_dns_proxy.py:666,667 |
| 225 | function | `connection_made` | `_UdpUpstream` | pfb_dns_proxy.py:562; test_hostile.py:340 |
| 225 | parameter | `transport` | `_UdpUpstream.connection_made` | Bound in this function; direct calls indexed on its declaration |
| 226 | field write | `self.transport` | `_UdpUpstream.connection_made` | pfb_dns_proxy.py:450,456,482,483,492 (+12); frontend_helpers.py:223,225,231,232,250 (+7); test_connection_limits.py:435; test_hostile.py:159,164,170,338,340 (+3); test_integration_unbound.py:452,454,459,461; test_no_module.py:208,212,213,217; pfb_unbound.py:1117,1362,1366,1702,2260 (+3); pfblockerng.inc:446,15208,22071,22760; test_smoke_dns_proxy.py:666,667 |
| 228 | function | `datagram_received` | `_UdpUpstream` | pfb_dns_proxy.py:565,595,604; frontend_helpers.py:239; test_hostile.py:142,343; test_no_module.py:66 |
| 228 | parameter | `data` | `_UdpUpstream.datagram_received` | Bound in this function; direct calls indexed on its declaration |
| 228 | parameter | `addr` | `_UdpUpstream.datagram_received` | Bound in this function; direct calls indexed on its declaration |
| 231 | If | `not self.owner.silent and self.transport is not None` | `_UdpUpstream.datagram_received` | pfb_dns_proxy.py:565,595,604; frontend_helpers.py:228,239; test_hostile.py:142,343; test_no_module.py:66 |
| 235 | type | `_OneReply` | `<module>` | frontend_helpers.py:251,283 |
| 236 | function | `__init__` | `_OneReply` | pfb_dns_proxy.py:298,558,592,600,635; unbound_shim.py:155,169,233,260,309 (+1); frontend_constants.py:60,61; frontend_helpers.py:107,135,182,221; test_connection_limits.py:36,37,290; test_hostile.py:139,336; test_integration_unbound.py:104,156; test_no_module.py:63; pfb_unbound.py:995,1589,3421,3422,6490; unboundmodule.py:425 |
| 236 | parameter | `result` | `_OneReply.__init__` | Bound in this function; direct calls indexed on its declaration |
| 237 | field write | `self.result` | `_OneReply.__init__` | pfb_dns_proxy.py:231,600,602,605,606 (+5); frontend_helpers.py:236,240,241,249,251 (+3); test_connection_limits.py:154; test_integration_unbound.py:658; test_listen_errors.py:76,79; test_no_module.py:263,266; test_upstream_observer.py:404,407; pfb_unbound.py:203,204,206,270,2596 (+33); pfblockerng.inc:1864,1867,2096,2102,2116 (+136); pfblockerng.sh:263,521,566,651,681 (+5); unboundmodule.py:285,287,312; test_smoke_dns_proxy.py:204,205,206,207,309 (+9) |
| 239 | function | `datagram_received` | `_OneReply` | pfb_dns_proxy.py:565,595,604; frontend_helpers.py:228; test_hostile.py:142,343; test_no_module.py:66 |
| 239 | parameter | `data` | `_OneReply.datagram_received` | Bound in this function; direct calls indexed on its declaration |
| 239 | parameter | `addr` | `_OneReply.datagram_received` | Bound in this function; direct calls indexed on its declaration |
| 240 | If | `not self.result.done()` | `_OneReply.datagram_received` | pfb_dns_proxy.py:565,595,604; frontend_helpers.py:228,239; test_hostile.py:142,343; test_no_module.py:66 |
| 244 | function | `udp_exchange` | `<module>` | test_connection_limits.py:27,279; test_frontend_e2e.py:31,411,414,462,496; test_hostile.py:33,198,366; test_integration_unbound.py:40,260,261,278,293 (+12); test_listen_errors.py:27,80; test_no_module.py:34,132,267,315; test_privilege_drop.py:31,263; test_safesearch.py:29,273; test_upstream_observer.py:30,431 |
| 245 | parameter | `server` | `udp_exchange` | Bound in this function; direct calls indexed on its declaration |
| 245 | parameter | `wire` | `udp_exchange` | Bound in this function; direct calls indexed on its declaration |
| 245 | parameter | `source` | `udp_exchange` | Bound in this function; direct calls indexed on its declaration |
| 253 | Try | `Try` | `udp_exchange` | frontend_helpers.py:244; test_connection_limits.py:27,279; test_frontend_e2e.py:31,411,414,462,496; test_hostile.py:33,198,366; test_integration_unbound.py:40,260,261,278,293 (+12); test_listen_errors.py:27,80; test_no_module.py:34,132,267,315; test_privilege_drop.py:31,263; test_safesearch.py:29,273; test_upstream_observer.py:30,431 |
| 260 | function | `tcp_exchange` | `<module>` | test_frontend_e2e.py:30,412,415; test_integration_unbound.py:38,279,294,346,399 (+1); test_no_module.py:33,133; test_safesearch.py:28,276 |
| 261 | parameter | `server` | `tcp_exchange` | Bound in this function; direct calls indexed on its declaration |
| 261 | parameter | `wire` | `tcp_exchange` | Bound in this function; direct calls indexed on its declaration |
| 261 | parameter | `source` | `tcp_exchange` | Bound in this function; direct calls indexed on its declaration |
| 265 | Try | `Try` | `tcp_exchange` | frontend_helpers.py:260; test_frontend_e2e.py:30,412,415; test_integration_unbound.py:38,279,294,346,399 (+1); test_no_module.py:33,133; test_safesearch.py:28,276 |
| 275 | function | `udp_concurrent` | `<module>` | test_integration_unbound.py:39,459 |
| 275 | parameter | `server` | `udp_concurrent` | Bound in this function; direct calls indexed on its declaration |
| 275 | parameter | `queries` | `udp_concurrent` | Bound in this function; direct calls indexed on its declaration |
| 286 | Try | `Try` | `udp_concurrent` | frontend_helpers.py:275; test_integration_unbound.py:39,459 |
| 287 | For | `zip(transports, queries, strict=True)` | `udp_concurrent` | frontend_helpers.py:275; test_integration_unbound.py:39,459 |
| 291 | For | `transports` | `udp_concurrent` | frontend_helpers.py:275; test_integration_unbound.py:39,459 |
| 295 | function | `tcp_concurrent` | `<module>` | test_integration_unbound.py:37,459 |
| 295 | parameter | `server` | `tcp_concurrent` | Bound in this function; direct calls indexed on its declaration |
| 295 | parameter | `queries` | `tcp_concurrent` | Bound in this function; direct calls indexed on its declaration |
| 305 | function | `read_reply` | `tcp_concurrent` | frontend_helpers.py:313 |
| 305 | parameter | `reader` | `tcp_concurrent.read_reply` | Bound in this function; direct calls indexed on its declaration |
| 309 | Try | `Try` | `tcp_concurrent` | frontend_helpers.py:295; test_integration_unbound.py:37,459 |
| 310 | For | `zip(connections, queries, strict=True)` | `tcp_concurrent` | frontend_helpers.py:295; test_integration_unbound.py:37,459 |
| 316 | For | `connections` | `tcp_concurrent` | frontend_helpers.py:295; test_integration_unbound.py:37,459 |
| 321 | function | `running_proxy` | `<module>` | test_integration_unbound.py:34,442; test_no_module.py:30,314; test_privilege_drop.py:31,262 |
| 322 | parameter | `argv` | `running_proxy` | Bound in this function; direct calls indexed on its declaration |
| 322 | parameter | `interpreter` | `running_proxy` | Bound in this function; direct calls indexed on its declaration |
| 322 | parameter | `cwd` | `running_proxy` | Bound in this function; direct calls indexed on its declaration |
| 333 | Try | `Try` | `running_proxy` | frontend_helpers.py:321; test_integration_unbound.py:34,442; test_no_module.py:30,314; test_privilege_drop.py:31,262 |
| 337 | For | `child.stderr` | `running_proxy` | frontend_helpers.py:321; test_integration_unbound.py:34,442; test_no_module.py:30,314; test_privilege_drop.py:31,262 |
| 339 | If | `(match := re.search('listening on 127\\.0\\.0\\.1:(\\d+)', line))` | `running_proxy` | frontend_helpers.py:321; test_integration_unbound.py:34,442; test_no_module.py:30,314; test_privilege_drop.py:31,262 |
| 348 | If | `child.poll() is None` | `running_proxy` | frontend_helpers.py:321; test_integration_unbound.py:34,442; test_no_module.py:30,314; test_privilege_drop.py:31,262 |
| 351 | If | `child.stderr is not None` | `running_proxy` | frontend_helpers.py:321; test_integration_unbound.py:34,442; test_no_module.py:30,314; test_privilege_drop.py:31,262 |

### tests/dns_proxy/hang_guard.py

| Line | Unit | Name or guard | Owner | Search consumers |
|---|---|---|---|---|
| 19 | function | `hang_guard` | `<module>` | conftest.py:15; hang_guard.py:3; test_hostile.py:247 |
| 22 | function | `on_alarm` | `hang_guard` | hang_guard.py:25 |
| 22 | parameter | `_signum` | `hang_guard.on_alarm` | Bound in this function; direct calls indexed on its declaration |
| 22 | parameter | `_frame` | `hang_guard.on_alarm` | Bound in this function; direct calls indexed on its declaration |
| 27 | Try | `Try` | `hang_guard` | conftest.py:15; hang_guard.py:3,19; test_hostile.py:247 |

### tests/dns_proxy/test_connection_limits.py

| Line | Unit | Name or guard | Owner | Search consumers |
|---|---|---|---|---|
| 29 | binding | `ZONE` | `<module>` | test_connection_limits.py:195,228,322; test_dot.py:43,238,260; test_frontend_e2e.py:36,66,80,87,97 (+21); test_hostile.py:37,80,153,281; test_no_module.py:40,77,106,114,115 (+7); test_safesearch.py:39,122,137,147,158 (+10); pfb_unbound.py:4048,4050,4930,5021,5113 (+3); pfblockerng.inc:11832 |
| 30 | binding | `Connection` | `<module>` | test_connection_limits.py:60,87,108; pfblockerng.inc:524 |
| 33 | type | `WatchedFrontend` | `<module>` | test_connection_limits.py:116,150,196,229,256 (+4) |
| 36 | function | `__init__` | `WatchedFrontend` | pfb_dns_proxy.py:298,558,592,600,635; unbound_shim.py:155,169,233,260,309 (+1); frontend_constants.py:60,61; frontend_helpers.py:107,135,182,221,236; test_connection_limits.py:37,290; test_hostile.py:139,336; test_integration_unbound.py:104,156; test_no_module.py:63; pfb_unbound.py:995,1589,3421,3422,6490; unboundmodule.py:425 |
| 36 | parameter | `args` | `WatchedFrontend.__init__` | Bound in this function; direct calls indexed on its declaration |
| 36 | parameter | `kwargs` | `WatchedFrontend.__init__` | Bound in this function; direct calls indexed on its declaration |
| 38 | field write | `self.finished` | `WatchedFrontend.__init__` | pfb_dns_proxy.py:91; unbound_shim.py:5; test_connection_limits.py:34,44,117,119,121 (+3); pfb_unbound.py:5961,5969,5970,5975,5984 (+4); pfblockerng.inc:7350; unboundmodule.py:121,127 |
| 40 | function | `_tcp_client` | `WatchedFrontend` | pfb_dns_proxy.py:477,515; frontend_helpers.py:192,204; test_connection_limits.py:42,306; test_hostile.py:265 |
| 40 | parameter | `args` | `WatchedFrontend._tcp_client` | Bound in this function; direct calls indexed on its declaration |
| 40 | parameter | `kwargs` | `WatchedFrontend._tcp_client` | Bound in this function; direct calls indexed on its declaration |
| 41 | Try | `Try` | `WatchedFrontend._tcp_client` | pfb_dns_proxy.py:477,515; frontend_helpers.py:192,204; test_connection_limits.py:40,42,306; test_hostile.py:265 |
| 48 | type | `Listener` | `<module>` | pfb_dns_proxy.py:189,204,227,230,233 (+3); frontend_helpers.py:45,47; test_connection_limits.py:66,70,74,79,108 (+8); test_smoke_dns_proxy.py:133,156,320,323 |
| 49 | field | `tls` | `Listener` | test_connection_limits.py:54,61,66,70,159 (+1); test_privilege_drop.py:82,107; pfblockerng.inc:22748,22758; test_smoke_dns_proxy.py:405,406; DnsProxyResolverMoveTest.php:605 |
| 50 | field | `trust` | `Listener` | dot_helpers.py:90,95,99,116,118 (+1); test_connection_limits.py:62,68,69,70,389 (+2); test_dot.py:220,221,248,250,272 (+2); test_integration_unbound.py:357,358,368,369,416 (+2); test_no_module.py:154,155,164; pfblockerng.inc:10094,16765 |
| 51 | field | `context` | `Listener` | pfb_dns_proxy.py:21,471,473,477,516 (+5); pfsense_dot.py:1,98,100,101,111 (+1); dot_helpers.py:99,101,103,119,121; frontend_helpers.py:64,67; test_connection_limits.py:55,394,395; test_dot.py:149,166,169,170; test_no_module.py:156,162; test_privilege_drop.py:1; pfb_unbound.py:4354,7605,7607; pfblockerng.inc:787,823,824,829,1885 (+8) |
| 53 | function | `start` | `Listener` | dnswire.py:242,245,247; pfb_upstream_observer.py:54; frontend_helpers.py:144,159,332; test_connection_limits.py:197,230,257,319,324 (+2); test_dot.py:319; test_hostile.py:324; test_integration_unbound.py:114,195,198; test_privilege_drop.py:216; test_unbound_clause_shape.py:98,101; pfb_unbound.py:316,320,325,326,327 (+26); pfblockerng.inc:279,956,961,963,966 (+43); pfblockerng.sh:264,518,1359,1627,1669; conftest.py:176; test_smoke_dns_proxy.py:473,634,635,636,642 (+1); DnsProxyResolverMoveTest.php:422 |
| 53 | parameter | `frontend` | `Listener.start` | Bound in this function; direct calls indexed on its declaration |
| 54 | If | `self.tls` | `Listener.start` | dnswire.py:242,245,247; pfb_upstream_observer.py:54; frontend_helpers.py:144,159,332; test_connection_limits.py:53,197,230,257,319 (+3); test_dot.py:319; test_hostile.py:324; test_integration_unbound.py:114,195,198; test_privilege_drop.py:216; test_unbound_clause_shape.py:98,101; pfb_unbound.py:316,320,325,326,327 (+26); pfblockerng.inc:279,956,961,963,966 (+43); pfblockerng.sh:264,518,1359,1627,1669; conftest.py:176; test_smoke_dns_proxy.py:473,634,635,636,642 (+1); DnsProxyResolverMoveTest.php:422 |
| 60 | function | `connect` | `Listener` | test_connection_limits.py:110,127,153,157,258 (+2); pfb_unbound.py:2910,2942,2946,3029; pfblockerng.inc:459,489,522,15695,16289 (+2) |
| 60 | parameter | `server` | `Listener.connect` | Bound in this function; direct calls indexed on its declaration |
| 61 | If | `self.tls` | `Listener.connect` | test_connection_limits.py:60,110,127,153,157 (+3); pfb_unbound.py:2910,2942,2946,3029; pfblockerng.inc:459,489,522,15695,16289 (+2) |
| 66 | function | `_listener` | `<module>` | test_connection_limits.py:75,80; conftest.py:177,178,180 |
| 66 | parameter | `tls` | `_listener` | Bound in this function; direct calls indexed on its declaration |
| 66 | parameter | `directory` | `_listener` | Bound in this function; direct calls indexed on its declaration |
| 66 | parameter | `certificate` | `_listener` | Bound in this function; direct calls indexed on its declaration |
| 74 | function | `listener` | `<module>` | pfb_dns_proxy.py:473,479,480,481,482 (+3); frontend_helpers.py:52,53,180; test_connection_limits.py:4,6,108,110,124 (+21); test_dot.py:1,257; test_listen_errors.py:145,171,194; test_unbound_clause_shape.py:101; test_upstream_observer.py:122,124,127; pfb_unbound.py:3467; DnsProxyResolverMoveTest.php:12,464,467 |
| 74 | parameter | `request` | `listener` | Bound in this function; direct calls indexed on its declaration |
| 74 | parameter | `tmp_path` | `listener` | Bound in this function; direct calls indexed on its declaration |
| 74 | parameter | `certificate` | `listener` | Bound in this function; direct calls indexed on its declaration |
| 79 | function | `dot_listener` | `<module>` | test_connection_limits.py:317,324,325,327,338 (+5) |
| 79 | parameter | `tmp_path` | `dot_listener` | Bound in this function; direct calls indexed on its declaration |
| 79 | parameter | `certificate` | `dot_listener` | Bound in this function; direct calls indexed on its declaration |
| 83 | function | `_framed` | `<module>` | test_connection_limits.py:89,164; test_no_module.py:58,183 |
| 83 | parameter | `wire` | `_framed` | Bound in this function; direct calls indexed on its declaration |
| 87 | function | `_ask` | `<module>` | test_connection_limits.py:111,202,263,372 |
| 87 | parameter | `connection` | `_ask` | Bound in this function; direct calls indexed on its declaration |
| 87 | parameter | `qid` | `_ask` | Bound in this function; direct calls indexed on its declaration |
| 87 | parameter | `name` | `_ask` | Bound in this function; direct calls indexed on its declaration |
| 95 | function | `_until_closed` | `<module>` | test_connection_limits.py:145,165,261,370,399 |
| 95 | parameter | `reader` | `_until_closed` | Bound in this function; direct calls indexed on its declaration |
| 98 | Try | `Try` | `_until_closed` | test_connection_limits.py:95,145,165,261,370 (+1) |
| 99 | While | `(chunk := (await asyncio.wait_for(reader.read(65536), WATCHDOG)))` | `_until_closed` | test_connection_limits.py:95,145,165,261,370 (+1) |
| 101 | ExceptHandler | `TimeoutError` | `_until_closed` | test_connection_limits.py:95,145,165,261,370 (+1) |
| 103 | ExceptHandler | `(ConnectionError, ssl.SSLError)` | `_until_closed` | test_connection_limits.py:95,145,165,261,370 (+1) |
| 108 | function | `_served` | `<module>` | test_connection_limits.py:198,205,233,325 |
| 108 | parameter | `listener` | `_served` | Bound in this function; direct calls indexed on its declaration |
| 108 | parameter | `server` | `_served` | Bound in this function; direct calls indexed on its declaration |
| 108 | parameter | `qid` | `_served` | Bound in this function; direct calls indexed on its declaration |
| 116 | function | `_slot_freed` | `<module>` | test_connection_limits.py:168,371 |
| 116 | parameter | `frontend` | `_slot_freed` | Bound in this function; direct calls indexed on its declaration |
| 118 | Try | `Try` | `_slot_freed` | test_connection_limits.py:116,168,371 |
| 120 | ExceptHandler | `TimeoutError` | `_slot_freed` | test_connection_limits.py:116,168,371 |
| 124 | function | `_handshake_outcome` | `<module>` | test_connection_limits.py:327,345 |
| 124 | parameter | `listener` | `_handshake_outcome` | Bound in this function; direct calls indexed on its declaration |
| 124 | parameter | `server` | `_handshake_outcome` | Bound in this function; direct calls indexed on its declaration |
| 126 | Try | `Try` | `_handshake_outcome` | test_connection_limits.py:124,327,345 |
| 128 | ExceptHandler | `(ConnectionError, ssl.SSLError)` | `_handshake_outcome` | test_connection_limits.py:124,327,345 |
| 134 | function | `_hello_answer` | `<module>` | test_connection_limits.py:328 |
| 134 | parameter | `server` | `_hello_answer` | Bound in this function; direct calls indexed on its declaration |
| 138 | Try | `Try` | `_hello_answer` | test_connection_limits.py:134,328 |
| 140 | ExceptHandler | `ssl.SSLWantReadError` | `_hello_answer` | test_connection_limits.py:134,328 |
| 143 | Try | `Try` | `_hello_answer` | test_connection_limits.py:134,328 |
| 150 | function | `_turned_away` | `<module>` | test_connection_limits.py:200,234,235,260 |
| 150 | parameter | `listener` | `_turned_away` | Bound in this function; direct calls indexed on its declaration |
| 150 | parameter | `server` | `_turned_away` | Bound in this function; direct calls indexed on its declaration |
| 150 | parameter | `frontend` | `_turned_away` | Bound in this function; direct calls indexed on its declaration |
| 156 | Try | `Try` | `_turned_away` | test_connection_limits.py:150,200,234,235,260 |
| 158 | ExceptHandler | `(ConnectionError, ssl.SSLError)` | `_turned_away` | test_connection_limits.py:150,200,234,235,260 |
| 162 | Try | `Try` | `_turned_away` | test_connection_limits.py:150,200,234,235,260 |
| 172 | binding | `TRACEBACK_HEADER` | `<module>` | test_connection_limits.py:177,178,428 |
| 175 | function | `_tracebacks_logged` | `<module>` | test_connection_limits.py:409,438,447 |
| 175 | parameter | `caplog` | `_tracebacks_logged` | Bound in this function; direct calls indexed on its declaration |
| 175 | parameter | `stderr` | `_tracebacks_logged` | Bound in this function; direct calls indexed on its declaration |
| 181 | function | `_overload_lines` | `<module>` | test_connection_limits.py:217,218,236 |
| 181 | parameter | `warnings` | `_overload_lines` | Bound in this function; direct calls indexed on its declaration |
| 188 | function | `test_connections_beyond_the_cap_are_closed_unread_and_the_others_keep_working` | `<module>` | pytest collection |
| 189 | parameter | `booted` | `test_connections_beyond_the_cap_are_closed_unread_and_the_others_keep_working` | Bound in this function; direct calls indexed on its declaration |
| 189 | parameter | `listener` | `test_connections_beyond_the_cap_are_closed_unread_and_the_others_keep_working` | Bound in this function; direct calls indexed on its declaration |
| 189 | parameter | `monkeypatch` | `test_connections_beyond_the_cap_are_closed_unread_and_the_others_keep_working` | Bound in this function; direct calls indexed on its declaration |
| 194 | function | `scenario` | `test_connections_beyond_the_cap_are_closed_unread_and_the_others_keep_working` | test_connection_limits.py:213,227,242,255,269 (+12); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 199 | Try | `Try` | `test_connections_beyond_the_cap_are_closed_unread_and_the_others_keep_working.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 209 | For | `held` | `test_connections_beyond_the_cap_are_closed_unread_and_the_others_keep_working.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 221 | function | `test_a_new_overload_after_the_clients_drained_is_logged_again` | `<module>` | pytest collection |
| 222 | parameter | `booted` | `test_a_new_overload_after_the_clients_drained_is_logged_again` | Bound in this function; direct calls indexed on its declaration |
| 222 | parameter | `listener` | `test_a_new_overload_after_the_clients_drained_is_logged_again` | Bound in this function; direct calls indexed on its declaration |
| 222 | parameter | `monkeypatch` | `test_a_new_overload_after_the_clients_drained_is_logged_again` | Bound in this function; direct calls indexed on its declaration |
| 227 | function | `scenario` | `test_a_new_overload_after_the_clients_drained_is_logged_again` | test_connection_limits.py:194,213,242,255,269 (+12); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 232 | For | `(1, 2)` | `test_a_new_overload_after_the_clients_drained_is_logged_again.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 245 | function | `test_the_default_idle_timeout_is_30_seconds` | `<module>` | pytest collection |
| 250 | function | `test_a_client_that_sends_nothing_holds_its_slot_only_until_the_idle_timeout` | `<module>` | pytest collection |
| 251 | parameter | `booted` | `test_a_client_that_sends_nothing_holds_its_slot_only_until_the_idle_timeout` | Bound in this function; direct calls indexed on its declaration |
| 251 | parameter | `listener` | `test_a_client_that_sends_nothing_holds_its_slot_only_until_the_idle_timeout` | Bound in this function; direct calls indexed on its declaration |
| 251 | parameter | `monkeypatch` | `test_a_client_that_sends_nothing_holds_its_slot_only_until_the_idle_timeout` | Bound in this function; direct calls indexed on its declaration |
| 255 | function | `scenario` | `test_a_client_that_sends_nothing_holds_its_slot_only_until_the_idle_timeout` | test_connection_limits.py:194,213,227,242,269 (+12); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 259 | Try | `Try` | `test_a_client_that_sends_nothing_holds_its_slot_only_until_the_idle_timeout.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 274 | function | `test_the_tcp_cap_does_not_limit_udp` | `<module>` | pytest collection |
| 274 | parameter | `booted` | `test_the_tcp_cap_does_not_limit_udp` | Bound in this function; direct calls indexed on its declaration |
| 275 | function | `scenario` | `test_the_tcp_cap_does_not_limit_udp` | test_connection_limits.py:194,213,227,242,255 (+12); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 278 | Try | `Try` | `test_the_tcp_cap_does_not_limit_udp.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 287 | type | `_ResetBeforeTheHandlerRan` | `<module>` | test_connection_limits.py:302 |
| 290 | function | `__init__` | `_ResetBeforeTheHandlerRan` | pfb_dns_proxy.py:298,558,592,600,635; unbound_shim.py:155,169,233,260,309 (+1); frontend_constants.py:60,61; frontend_helpers.py:107,135,182,221,236; test_connection_limits.py:36,37; test_hostile.py:139,336; test_integration_unbound.py:104,156; test_no_module.py:63; pfb_unbound.py:995,1589,3421,3422,6490; unboundmodule.py:425 |
| 291 | field write | `self.closed` | `_ResetBeforeTheHandlerRan.__init__` | pfb_dns_proxy.py:48,90,657; frontend_helpers.py:46; test_connection_limits.py:3,96,214,297,309; test_no_module.py:187; pfb_unbound.py:3074,6830; pfblockerng.inc:80,1064,1316,1830,7398 (+7); pfblockerng.sh:34; pfb_python.sh:8 |
| 293 | function | `get_extra_info` | `_ResetBeforeTheHandlerRan` | pfb_dns_proxy.py:526,578; dot_helpers.py:110; frontend_helpers.py:255,270; test_hostile.py:214,363 |
| 293 | parameter | `name` | `_ResetBeforeTheHandlerRan.get_extra_info` | Bound in this function; direct calls indexed on its declaration |
| 293 | parameter | `default` | `_ResetBeforeTheHandlerRan.get_extra_info` | Bound in this function; direct calls indexed on its declaration |
| 296 | function | `close` | `_ResetBeforeTheHandlerRan` | pfb_dns_proxy.py:194,197,222,454,489 (+12); pfb_upstream_observer.py:62; dot_helpers.py:112; frontend_helpers.py:53,163,170,200,201 (+6); test_connection_limits.py:96,130,147,167,203 (+8); test_frontend_e2e.py:446; test_hostile.py:170,232,276,292,293 (+1); test_integration_unbound.py:134,194,202,203; test_no_module.py:192,194,217; test_privilege_drop.py:243; test_unbound_clause_shape.py:105; test_upstream_observer.py:69; pfb_unbound.py:739,959,984,1016,1031 (+19); pfblockerng.inc:5396,5488,5500,7437,14075 (+5); pfblockerng.sh:1329,1377,1381,1404,1435 (+1); conftest.py:37 |
| 297 | field write | `self.closed` | `_ResetBeforeTheHandlerRan.close` | pfb_dns_proxy.py:48,90,657; frontend_helpers.py:46; test_connection_limits.py:3,96,214,291,309; test_no_module.py:187; pfb_unbound.py:3074,6830; pfblockerng.inc:80,1064,1316,1830,7398 (+7); pfblockerng.sh:34; pfb_python.sh:8 |
| 300 | function | `test_a_connection_that_is_gone_before_its_handler_runs_does_not_keep_a_slot` | `<module>` | pytest collection |
| 300 | parameter | `booted` | `test_a_connection_that_is_gone_before_its_handler_runs_does_not_keep_a_slot` | Bound in this function; direct calls indexed on its declaration |
| 304 | function | `scenario` | `test_a_connection_that_is_gone_before_its_handler_runs_does_not_keep_a_slot` | test_connection_limits.py:194,213,227,242,255 (+12); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 305 | For | `writers` | `test_a_connection_that_is_gone_before_its_handler_runs_does_not_keep_a_slot.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 316 | function | `test_a_dot_client_over_the_cap_is_refused_during_its_handshake_and_sent_no_handshake_bytes` | `<module>` | pytest collection |
| 317 | parameter | `booted` | `test_a_dot_client_over_the_cap_is_refused_during_its_handshake_and_sent_no_handshake_bytes` | Bound in this function; direct calls indexed on its declaration |
| 317 | parameter | `dot_listener` | `test_a_dot_client_over_the_cap_is_refused_during_its_handshake_and_sent_no_handshake_bytes` | Bound in this function; direct calls indexed on its declaration |
| 317 | parameter | `monkeypatch` | `test_a_dot_client_over_the_cap_is_refused_during_its_handshake_and_sent_no_handshake_bytes` | Bound in this function; direct calls indexed on its declaration |
| 321 | function | `scenario` | `test_a_dot_client_over_the_cap_is_refused_during_its_handshake_and_sent_no_handshake_bytes` | test_connection_limits.py:194,213,227,242,255 (+12); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 326 | Try | `Try` | `test_a_dot_client_over_the_cap_is_refused_during_its_handshake_and_sent_no_handshake_bytes.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 331 | For | `held` | `test_a_dot_client_over_the_cap_is_refused_during_its_handshake_and_sent_no_handshake_bytes.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 338 | function | `test_a_dot_client_still_in_its_handshake_holds_a_slot` | `<module>` | pytest collection |
| 338 | parameter | `booted` | `test_a_dot_client_still_in_its_handshake_holds_a_slot` | Bound in this function; direct calls indexed on its declaration |
| 338 | parameter | `dot_listener` | `test_a_dot_client_still_in_its_handshake_holds_a_slot` | Bound in this function; direct calls indexed on its declaration |
| 339 | function | `scenario` | `test_a_dot_client_still_in_its_handshake_holds_a_slot` | test_connection_limits.py:194,213,227,242,255 (+12); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 344 | Try | `Try` | `test_a_dot_client_still_in_its_handshake_holds_a_slot.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 356 | function | `test_the_default_handshake_deadline_is_10_seconds` | `<module>` | pytest collection |
| 360 | function | `test_a_dot_client_that_never_sends_a_hello_is_disconnected_at_the_handshake_timeout_and_its_slot_is_freed` | `<module>` | pytest collection |
| 361 | parameter | `booted` | `test_a_dot_client_that_never_sends_a_hello_is_disconnected_at_the_handshake_timeout_and_its_slot_is_freed` | Bound in this function; direct calls indexed on its declaration |
| 361 | parameter | `dot_listener` | `test_a_dot_client_that_never_sends_a_hello_is_disconnected_at_the_handshake_timeout_and_its_slot_is_freed` | Bound in this function; direct calls indexed on its declaration |
| 361 | parameter | `monkeypatch` | `test_a_dot_client_that_never_sends_a_hello_is_disconnected_at_the_handshake_timeout_and_its_slot_is_freed` | Bound in this function; direct calls indexed on its declaration |
| 365 | function | `scenario` | `test_a_dot_client_that_never_sends_a_hello_is_disconnected_at_the_handshake_timeout_and_its_slot_is_freed` | test_connection_limits.py:194,213,227,242,255 (+12); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 369 | Try | `Try` | `test_a_dot_client_that_never_sends_a_hello_is_disconnected_at_the_handshake_timeout_and_its_slot_is_freed.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 381 | function | `test_a_non_tls_client_is_dropped_without_a_traceback_and_the_next_client_is_served` | `<module>` | pytest collection |
| 382 | parameter | `booted` | `test_a_non_tls_client_is_dropped_without_a_traceback_and_the_next_client_is_served` | Bound in this function; direct calls indexed on its declaration |
| 383 | parameter | `certificate` | `test_a_non_tls_client_is_dropped_without_a_traceback_and_the_next_client_is_served` | Bound in this function; direct calls indexed on its declaration |
| 384 | parameter | `tmp_path` | `test_a_non_tls_client_is_dropped_without_a_traceback_and_the_next_client_is_served` | Bound in this function; direct calls indexed on its declaration |
| 385 | parameter | `caplog` | `test_a_non_tls_client_is_dropped_without_a_traceback_and_the_next_client_is_served` | Bound in this function; direct calls indexed on its declaration |
| 386 | parameter | `capfd` | `test_a_non_tls_client_is_dropped_without_a_traceback_and_the_next_client_is_served` | Bound in this function; direct calls indexed on its declaration |
| 392 | function | `scenario` | `test_a_non_tls_client_is_dropped_without_a_traceback_and_the_next_client_is_served` | test_connection_limits.py:194,213,227,242,255 (+12); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 397 | Try | `Try` | `test_a_non_tls_client_is_dropped_without_a_traceback_and_the_next_client_is_served.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 415 | function | `_a_real_traceback` | `<module>` | test_connection_limits.py:427 |
| 416 | Try | `Try` | `_a_real_traceback` | test_connection_limits.py:415,427 |
| 418 | ExceptHandler | `RuntimeError` | `_a_real_traceback` | test_connection_limits.py:415,427 |
| 423 | function | `test_the_traceback_predicate_flags_a_log_that_has_one` | `<module>` | pytest collection |
| 424 | parameter | `channel` | `test_the_traceback_predicate_flags_a_log_that_has_one` | Bound in this function; direct calls indexed on its declaration |
| 424 | parameter | `caplog` | `test_the_traceback_predicate_flags_a_log_that_has_one` | Bound in this function; direct calls indexed on its declaration |
| 424 | parameter | `capfd` | `test_the_traceback_predicate_flags_a_log_that_has_one` | Bound in this function; direct calls indexed on its declaration |
| 429 | If | `channel == 'log-text'` | `test_the_traceback_predicate_flags_a_log_that_has_one` | test_connection_limits.py:423 |
| 431 | If | `channel == 'log-exc-info'` | `test_the_traceback_predicate_flags_a_log_that_has_one` | test_connection_limits.py:423 |
| 432 | Try | `Try` | `test_the_traceback_predicate_flags_a_log_that_has_one` | test_connection_limits.py:423 |
| 434 | ExceptHandler | `RuntimeError` | `test_the_traceback_predicate_flags_a_log_that_has_one` | test_connection_limits.py:423 |
| 441 | function | `test_the_traceback_predicate_passes_a_log_without_one` | `<module>` | pytest collection |
| 442 | parameter | `caplog` | `test_the_traceback_predicate_passes_a_log_without_one` | Bound in this function; direct calls indexed on its declaration |
| 442 | parameter | `capfd` | `test_the_traceback_predicate_passes_a_log_without_one` | Bound in this function; direct calls indexed on its declaration |

### tests/dns_proxy/test_dnswire.py

| Line | Unit | Name or guard | Owner | Search consumers |
|---|---|---|---|---|
| 11 | binding | `WWW` | `<module>` | test_dnswire.py:46,50,91,96,174 (+2) |
| 12 | binding | `IN` | `<module>` | dnswire.py:367,370,374; unbound_shim.py:189; frontend_helpers.py:71; test_connection_limits.py:29; test_dnswire.py:20,31,32,33,34 (+20); test_dot.py:43; test_frontend_e2e.py:37,39,40,43,44; test_hostile.py:36,37,352; test_integration_unbound.py:59,60,61,63,64 (+18); test_no_module.py:41,42; test_safesearch.py:40,41,42,43,44 (+12); test_unbound_shim.py:199,226,241,252,260 (+5); pfb_unbound.py:5291,7301,7368,7420,7453 (+5); pfblockerng.inc:1554,9723,9734,14776,15546; conftest.py:153; unboundmodule.py:418; test_smoke_dns_proxy.py:415 |
| 15 | function | `_hdr` | `<module>` | test_dnswire.py:46,50,81,91,96 (+13); test_hostile.py:41,51,62,67,103 (+1) |
| 15 | parameter | `qd` | `_hdr` | Bound in this function; direct calls indexed on its declaration |
| 15 | parameter | `an` | `_hdr` | Bound in this function; direct calls indexed on its declaration |
| 15 | parameter | `ns` | `_hdr` | Bound in this function; direct calls indexed on its declaration |
| 15 | parameter | `ar` | `_hdr` | Bound in this function; direct calls indexed on its declaration |
| 15 | parameter | `flags` | `_hdr` | Bound in this function; direct calls indexed on its declaration |
| 15 | parameter | `qid` | `_hdr` | Bound in this function; direct calls indexed on its declaration |
| 19 | function | `_rr` | `<module>` | test_dnswire.py:78,79,80,91 |
| 19 | parameter | `owner` | `_rr` | Bound in this function; direct calls indexed on its declaration |
| 19 | parameter | `rtype` | `_rr` | Bound in this function; direct calls indexed on its declaration |
| 19 | parameter | `rdata` | `_rr` | Bound in this function; direct calls indexed on its declaration |
| 19 | parameter | `ttl` | `_rr` | Bound in this function; direct calls indexed on its declaration |
| 23 | function | `_response` | `<module>` | test_dnswire.py:57,161,164 |
| 44 | function | `test_encode_query_matches_hand_built_bytes` | `<module>` | pytest collection |
| 49 | function | `test_parse_hand_built_query` | `<module>` | pytest collection |
| 56 | function | `test_response_round_trips_and_compresses_owner_names` | `<module>` | pytest collection |
| 75 | function | `test_parse_expands_compression_pointers_inside_rdata` | `<module>` | pytest collection |
| 89 | function | `test_parse_keeps_rdata_of_types_that_may_not_be_compressed` | `<module>` | pytest collection |
| 95 | function | `test_parse_ignores_bytes_after_the_last_record` | `<module>` | pytest collection |
| 100 | function | `test_names_round_trip_escaped_labels` | `<module>` | pytest collection |
| 109 | function | `test_opt_record_marks_edns_and_carries_the_do_bit` | `<module>` | pytest collection |
| 133 | function | `test_rr_from_text_builds_the_wire_rdata` | `<module>` | pytest collection |
| 133 | parameter | `text` | `test_rr_from_text_builds_the_wire_rdata` | Bound in this function; direct calls indexed on its declaration |
| 133 | parameter | `rtype` | `test_rr_from_text_builds_the_wire_rdata` | Bound in this function; direct calls indexed on its declaration |
| 133 | parameter | `rdata` | `test_rr_from_text_builds_the_wire_rdata` | Bound in this function; direct calls indexed on its declaration |
| 153 | function | `test_rr_from_text_rejects_what_it_cannot_encode` | `<module>` | pytest collection |
| 153 | parameter | `text` | `test_rr_from_text_rejects_what_it_cannot_encode` | Bound in this function; direct calls indexed on its declaration |
| 162 | function | `test_every_truncation_of_a_valid_response_is_rejected` | `<module>` | pytest collection |
| 162 | parameter | `cut` | `test_every_truncation_of_a_valid_response_is_rejected` | Bound in this function; direct calls indexed on its declaration |
| 167 | function | `test_pointer_to_itself_is_rejected` | `<module>` | pytest collection |
| 172 | function | `test_forward_pointer_is_rejected` | `<module>` | pytest collection |
| 177 | function | `test_two_pointers_aimed_at_each_other_are_rejected` | `<module>` | pytest collection |
| 184 | function | `test_truncated_pointer_is_rejected` | `<module>` | pytest collection |
| 190 | function | `test_label_longer_than_63_or_reserved_type_is_rejected` | `<module>` | pytest collection |
| 190 | parameter | `length_octet` | `test_label_longer_than_63_or_reserved_type_is_rejected` | Bound in this function; direct calls indexed on its declaration |
| 197 | function | `test_encoding_a_label_longer_than_63_is_rejected` | `<module>` | pytest collection |
| 202 | function | `test_name_of_255_octets_is_accepted_and_256_is_not` | `<module>` | pytest collection |
| 211 | function | `test_empty_label_in_the_middle_of_a_name_is_rejected` | `<module>` | pytest collection |
| 216 | function | `test_question_count_zero_parses_to_no_questions` | `<module>` | pytest collection |
| 221 | function | `test_header_counts_larger_than_the_packet_are_rejected_before_parsing` | `<module>` | pytest collection |
| 226 | function | `test_header_shorter_than_twelve_bytes_is_rejected` | `<module>` | pytest collection |
| 231 | function | `test_rdlength_beyond_the_packet_is_rejected` | `<module>` | pytest collection |
| 237 | function | `test_name_inside_rdata_that_runs_past_rdlength_is_rejected` | `<module>` | pytest collection |

### tests/dns_proxy/test_dot.py

| Line | Unit | Name or guard | Owner | Search consumers |
|---|---|---|---|---|
| 38 | binding | `CRT` | `<module>` | test_dot.py:50,61,76,81,85 (+10) |
| 39 | binding | `KEY` | `<module>` | test_dot.py:50,61,76,85,87 (+9); pfb_unbound.py:5084; pfblockerng.inc:7118,15546 |
| 40 | binding | `CA1` | `<module>` | test_dot.py:77,81,85,86 |
| 41 | binding | `CA2` | `<module>` | test_dot.py:78,81 |
| 42 | binding | `VIP4` | `<module>` | test_dot.py:258; test_frontend_e2e.py:35,75,182,423,502; test_integration_unbound.py:53,265,309,375,473; test_no_module.py:38,279; test_safesearch.py:35,193 |
| 43 | binding | `ZONE` | `<module>` | test_connection_limits.py:29,195,228,322; test_dot.py:238,260; test_frontend_e2e.py:36,66,80,87,97 (+21); test_hostile.py:37,80,153,281; test_no_module.py:40,77,106,114,115 (+7); test_safesearch.py:39,122,137,147,158 (+10); pfb_unbound.py:4048,4050,4930,5021,5113 (+3); pfblockerng.inc:11832 |
| 44 | binding | `OTHER` | `<module>` | test_dot.py:50,224; pfb_unbound.py:2451; pfblockerng.inc:130,7623,8325,14776,15396 |
| 47 | function | `_write_config` | `<module>` | test_dot.py:60,71,80,86,88 (+5) |
| 47 | parameter | `tmp_path` | `_write_config` | Bound in this function; direct calls indexed on its declaration |
| 47 | parameter | `entries` | `_write_config` | Bound in this function; direct calls indexed on its declaration |
| 47 | parameter | `kwargs` | `_write_config` | Bound in this function; direct calls indexed on its declaration |
| 49 | If | `entries is None` | `_write_config` | test_dot.py:47,60,71,80,86 (+6) |
| 59 | function | `test_enabled_resolver_gives_its_port_certificate_and_key` | `<module>` | pytest collection |
| 59 | parameter | `tmp_path` | `test_enabled_resolver_gives_its_port_certificate_and_key` | Bound in this function; direct calls indexed on its declaration |
| 68 | function | `test_tls_port_is_pfsenses_tlsport_and_falls_back_to_853_when_it_is_not_a_port` | `<module>` | pytest collection |
| 69 | parameter | `tmp_path` | `test_tls_port_is_pfsenses_tlsport_and_falls_back_to_853_when_it_is_not_a_port` | Bound in this function; direct calls indexed on its declaration |
| 69 | parameter | `tlsport` | `test_tls_port_is_pfsenses_tlsport_and_falls_back_to_853_when_it_is_not_a_port` | Bound in this function; direct calls indexed on its declaration |
| 69 | parameter | `expected` | `test_tls_port_is_pfsenses_tlsport_and_falls_back_to_853_when_it_is_not_a_port` | Bound in this function; direct calls indexed on its declaration |
| 74 | function | `test_the_ca_chain_follows_the_certificate_as_unbound_is_given_it` | `<module>` | pytest collection |
| 74 | parameter | `tmp_path` | `test_the_ca_chain_follows_the_certificate_as_unbound_is_given_it` | Bound in this function; direct calls indexed on its declaration |
| 84 | function | `test_a_ca_chain_that_loops_or_breaks_ends_instead_of_hanging` | `<module>` | pytest collection |
| 84 | parameter | `tmp_path` | `test_a_ca_chain_that_loops_or_breaks_ends_instead_of_hanging` | Bound in this function; direct calls indexed on its declaration |
| 91 | binding | `GOOD` | `<module>` | test_dot.py:119 |
| 116 | function | `test_a_resolver_that_cannot_serve_dot_is_a_clear_error` | `<module>` | pytest collection |
| 117 | parameter | `tmp_path` | `test_a_resolver_that_cannot_serve_dot_is_a_clear_error` | Bound in this function; direct calls indexed on its declaration |
| 117 | parameter | `kwargs` | `test_a_resolver_that_cannot_serve_dot_is_a_clear_error` | Bound in this function; direct calls indexed on its declaration |
| 117 | parameter | `message` | `test_a_resolver_that_cannot_serve_dot_is_a_clear_error` | Bound in this function; direct calls indexed on its declaration |
| 126 | function | `test_the_resolvers_own_dot_switch_does_not_decide_whether_dot_is_served` | `<module>` | pytest collection |
| 126 | parameter | `tmp_path` | `test_the_resolvers_own_dot_switch_does_not_decide_whether_dot_is_served` | Bound in this function; direct calls indexed on its declaration |
| 140 | function | `test_a_missing_or_malformed_config_is_a_clear_error` | `<module>` | pytest collection |
| 140 | parameter | `tmp_path` | `test_a_missing_or_malformed_config_is_a_clear_error` | Bound in this function; direct calls indexed on its declaration |
| 152 | function | `test_the_context_is_loaded_from_private_files_that_do_not_outlive_it` | `<module>` | pytest collection |
| 153 | parameter | `certificate` | `test_the_context_is_loaded_from_private_files_that_do_not_outlive_it` | Bound in this function; direct calls indexed on its declaration |
| 153 | parameter | `monkeypatch` | `test_the_context_is_loaded_from_private_files_that_do_not_outlive_it` | Bound in this function; direct calls indexed on its declaration |
| 159 | function | `spy` | `test_the_context_is_loaded_from_private_files_that_do_not_outlive_it` | test_dot.py:165,202,206; test_frontend_e2e.py:115,119; test_hostile.py:310,314; test_privilege_drop.py:62,82,83 |
| 159 | parameter | `certfile` | `test_the_context_is_loaded_from_private_files_that_do_not_outlive_it.spy` | Bound in this function; direct calls indexed on its declaration |
| 159 | parameter | `keyfile` | `test_the_context_is_loaded_from_private_files_that_do_not_outlive_it.spy` | Bound in this function; direct calls indexed on its declaration |
| 159 | parameter | `password` | `test_the_context_is_loaded_from_private_files_that_do_not_outlive_it.spy` | Bound in this function; direct calls indexed on its declaration |
| 173 | function | `test_a_certificate_that_does_not_load_is_a_clear_error` | `<module>` | pytest collection |
| 173 | parameter | `certificate` | `test_a_certificate_that_does_not_load_is_a_clear_error` | Bound in this function; direct calls indexed on its declaration |
| 183 | function | `test_the_temporary_key_files_are_gone_after_a_failed_load` | `<module>` | pytest collection |
| 184 | parameter | `tmp_path` | `test_the_temporary_key_files_are_gone_after_a_failed_load` | Bound in this function; direct calls indexed on its declaration |
| 184 | parameter | `monkeypatch` | `test_the_temporary_key_files_are_gone_after_a_failed_load` | Bound in this function; direct calls indexed on its declaration |
| 184 | parameter | `key_kind` | `test_the_temporary_key_files_are_gone_after_a_failed_load` | Bound in this function; direct calls indexed on its declaration |
| 189 | If | `key_kind == 'encrypted'` | `test_the_temporary_key_files_are_gone_after_a_failed_load` | test_dot.py:183 |
| 199 | function | `refuse` | `test_the_temporary_key_files_are_gone_after_a_failed_load` | test_dot.py:204; test_integration_unbound.py:92,94; test_privilege_drop.py:147,151; test_upstream_observer.py:229,288; pfblockerng.inc:446,4880,5022,5024,16710 (+2); pfblockerng.sh:2387 |
| 202 | function | `spy` | `test_the_temporary_key_files_are_gone_after_a_failed_load` | test_dot.py:159,165,206; test_frontend_e2e.py:115,119; test_hostile.py:310,314; test_privilege_drop.py:62,82,83 |
| 202 | parameter | `certfile` | `test_the_temporary_key_files_are_gone_after_a_failed_load.spy` | Bound in this function; direct calls indexed on its declaration |
| 202 | parameter | `keyfile` | `test_the_temporary_key_files_are_gone_after_a_failed_load.spy` | Bound in this function; direct calls indexed on its declaration |
| 202 | parameter | `password` | `test_the_temporary_key_files_are_gone_after_a_failed_load.spy` | Bound in this function; direct calls indexed on its declaration |
| 204 | IfExp | `password is not None` | `test_the_temporary_key_files_are_gone_after_a_failed_load.spy` | test_dot.py:159,165,202,206; test_frontend_e2e.py:115,119; test_hostile.py:310,314; test_privilege_drop.py:62,82,83 |
| 216 | function | `test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address` | `<module>` | pytest collection |
| 217 | parameter | `module_dir` | `test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address` | Bound in this function; direct calls indexed on its declaration |
| 217 | parameter | `tmp_path` | `test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address` | Bound in this function; direct calls indexed on its declaration |
| 217 | parameter | `certificate` | `test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address` | Bound in this function; direct calls indexed on its declaration |
| 217 | parameter | `monkeypatch` | `test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address` | Bound in this function; direct calls indexed on its declaration |
| 230 | function | `boot_without_log_files` | `test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address` | test_dot.py:235; test_frontend_e2e.py:479,485; test_listen_errors.py:55,62; test_no_module.py:237,245; test_privilege_drop.py:74,84; test_upstream_observer.py:381,388 |
| 230 | parameter | `directory` | `test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address.boot_without_log_files` | Bound in this function; direct calls indexed on its declaration |
| 237 | function | `scenario` | `test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 246 | Try | `Try` | `test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 268 | function | `test_tls_1_2_and_1_3_clients_are_both_served` | `<module>` | pytest collection |
| 269 | parameter | `booted` | `test_tls_1_2_and_1_3_clients_are_both_served` | Bound in this function; direct calls indexed on its declaration |
| 269 | parameter | `tmp_path` | `test_tls_1_2_and_1_3_clients_are_both_served` | Bound in this function; direct calls indexed on its declaration |
| 269 | parameter | `certificate` | `test_tls_1_2_and_1_3_clients_are_both_served` | Bound in this function; direct calls indexed on its declaration |
| 269 | parameter | `max_version` | `test_tls_1_2_and_1_3_clients_are_both_served` | Bound in this function; direct calls indexed on its declaration |
| 269 | parameter | `negotiated` | `test_tls_1_2_and_1_3_clients_are_both_served` | Bound in this function; direct calls indexed on its declaration |
| 275 | function | `scenario` | `test_tls_1_2_and_1_3_clients_are_both_served` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 280 | Try | `Try` | `test_tls_1_2_and_1_3_clients_are_both_served.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 293 | function | `test_cli_dot_options_default_to_off_and_pfsenses_config_path` | `<module>` | pytest collection |
| 300 | function | `test_an_encrypted_private_key_is_refused_without_prompting_and_plain_dns_keeps_serving` | `<module>` | pytest collection |
| 301 | parameter | `module_dir` | `test_an_encrypted_private_key_is_refused_without_prompting_and_plain_dns_keeps_serving` | Bound in this function; direct calls indexed on its declaration |
| 301 | parameter | `tmp_path` | `test_an_encrypted_private_key_is_refused_without_prompting_and_plain_dns_keeps_serving` | Bound in this function; direct calls indexed on its declaration |
| 320 | Try | `Try` | `test_an_encrypted_private_key_is_refused_without_prompting_and_plain_dns_keeps_serving` | test_dot.py:300 |
| 324 | For | `child.stderr` | `test_an_encrypted_private_key_is_refused_without_prompting_and_plain_dns_keeps_serving` | test_dot.py:300 |
| 326 | If | `(match := re.search('listening on 127\\.0\\.0\\.1:(\\d+)', line))` | `test_an_encrypted_private_key_is_refused_without_prompting_and_plain_dns_keeps_serving` | test_dot.py:300 |
| 329 | If | `port is not None` | `test_an_encrypted_private_key_is_refused_without_prompting_and_plain_dns_keeps_serving` | test_dot.py:300 |
| 339 | If | `child.poll() is None` | `test_an_encrypted_private_key_is_refused_without_prompting_and_plain_dns_keeps_serving` | test_dot.py:300 |

### tests/dns_proxy/test_frontend_e2e.py

| Line | Unit | Name or guard | Owner | Search consumers |
|---|---|---|---|---|
| 34 | binding | `CLIENT` | `<module>` | test_frontend_e2e.py:49,107,124,172,184 (+1); test_no_module.py:37,55; test_safesearch.py:32,100; test_upstream_observer.py:37,75,114,174,198 (+1); pfblockerng.inc:6816 |
| 35 | binding | `VIP4` | `<module>` | test_dot.py:42,258; test_frontend_e2e.py:75,182,423,502; test_integration_unbound.py:53,265,309,375,473; test_no_module.py:38,279; test_safesearch.py:35,193 |
| 36 | binding | `ZONE` | `<module>` | test_connection_limits.py:29,195,228,322; test_dot.py:43,238,260; test_frontend_e2e.py:66,80,87,97,105 (+20); test_hostile.py:37,80,153,281; test_no_module.py:40,77,106,114,115 (+7); test_safesearch.py:39,122,137,147,158 (+10); pfb_unbound.py:4048,4050,4930,5021,5113 (+3); pfblockerng.inc:11832 |
| 49 | function | `_resolve` | `<module>` | test_frontend_e2e.py:68,80,88,97,105 (+21); test_no_module.py:53,78,88,100,108 (+1); test_safesearch.py:100,123,137,149,159 (+8) |
| 49 | parameter | `booted` | `_resolve` | Bound in this function; direct calls indexed on its declaration |
| 49 | parameter | `wire` | `_resolve` | Bound in this function; direct calls indexed on its declaration |
| 49 | parameter | `forward` | `_resolve` | Bound in this function; direct calls indexed on its declaration |
| 49 | parameter | `client` | `_resolve` | Bound in this function; direct calls indexed on its declaration |
| 54 | function | `_answers` | `<module>` | test_frontend_e2e.py:75,131,145,182,423 (+1); test_integration_unbound.py:246,265,266,286,309 (+9); test_safesearch.py:105,130,138,193,209 (+3) |
| 54 | parameter | `reply` | `_answers` | Bound in this function; direct calls indexed on its declaration |
| 58 | function | `_log_rows` | `<module>` | test_frontend_e2e.py:106,146,171,183,244 |
| 58 | parameter | `booted` | `_log_rows` | Bound in this function; direct calls indexed on its declaration |
| 58 | parameter | `name` | `_log_rows` | Bound in this function; direct calls indexed on its declaration |
| 65 | function | `test_blocked_name_gets_the_block_answer_and_never_reaches_unbound` | `<module>` | pytest collection |
| 65 | parameter | `booted` | `test_blocked_name_gets_the_block_answer_and_never_reaches_unbound` | Bound in this function; direct calls indexed on its declaration |
| 79 | function | `test_blocked_aaaa_gets_the_ipv6_block_address` | `<module>` | pytest collection |
| 79 | parameter | `booted` | `test_blocked_aaaa_gets_the_ipv6_block_address` | Bound in this function; direct calls indexed on its declaration |
| 86 | function | `test_blocked_type_without_an_address_gets_nodata_with_soa` | `<module>` | pytest collection |
| 86 | parameter | `booted` | `test_blocked_type_without_an_address_gets_nodata_with_soa` | Bound in this function; direct calls indexed on its declaration |
| 95 | function | `test_block_answer_keeps_the_client_case_clears_rd_and_echoes_edns` | `<module>` | pytest collection |
| 95 | parameter | `booted` | `test_block_answer_keeps_the_client_case_clears_rd_and_echoes_edns` | Bound in this function; direct calls indexed on its declaration |
| 104 | function | `test_block_is_logged_with_the_feed_and_the_client_address` | `<module>` | pytest collection |
| 104 | parameter | `booted` | `test_block_is_logged_with_the_feed_and_the_client_address` | Bound in this function; direct calls indexed on its declaration |
| 111 | function | `test_noaaaa_answer_is_nodata_and_fires_the_reply_callback` | `<module>` | pytest collection |
| 111 | parameter | `booted` | `test_noaaaa_answer_is_nodata_and_fires_the_reply_callback` | Bound in this function; direct calls indexed on its declaration |
| 111 | parameter | `monkeypatch` | `test_noaaaa_answer_is_nodata_and_fires_the_reply_callback` | Bound in this function; direct calls indexed on its declaration |
| 115 | function | `spy` | `test_noaaaa_answer_is_nodata_and_fires_the_reply_callback` | test_dot.py:159,165,202,206; test_frontend_e2e.py:119; test_hostile.py:310,314; test_privilege_drop.py:62,82,83 |
| 115 | parameter | `qinfo` | `test_noaaaa_answer_is_nodata_and_fires_the_reply_callback.spy` | Bound in this function; direct calls indexed on its declaration |
| 115 | parameter | `qstate` | `test_noaaaa_answer_is_nodata_and_fires_the_reply_callback.spy` | Bound in this function; direct calls indexed on its declaration |
| 115 | parameter | `rep` | `test_noaaaa_answer_is_nodata_and_fires_the_reply_callback.spy` | Bound in this function; direct calls indexed on its declaration |
| 115 | parameter | `rcode` | `test_noaaaa_answer_is_nodata_and_fires_the_reply_callback.spy` | Bound in this function; direct calls indexed on its declaration |
| 115 | parameter | `edns` | `test_noaaaa_answer_is_nodata_and_fires_the_reply_callback.spy` | Bound in this function; direct calls indexed on its declaration |
| 115 | parameter | `opts` | `test_noaaaa_answer_is_nodata_and_fires_the_reply_callback.spy` | Bound in this function; direct calls indexed on its declaration |
| 115 | parameter | `region` | `test_noaaaa_answer_is_nodata_and_fires_the_reply_callback.spy` | Bound in this function; direct calls indexed on its declaration |
| 115 | parameter | `kwargs` | `test_noaaaa_answer_is_nodata_and_fires_the_reply_callback.spy` | Bound in this function; direct calls indexed on its declaration |
| 127 | function | `test_python_control_txt_answer_round_trips_through_the_codec` | `<module>` | pytest collection |
| 127 | parameter | `booted` | `test_python_control_txt_answer_round_trips_through_the_codec` | Bound in this function; direct calls indexed on its declaration |
| 139 | function | `test_allowed_name_is_forwarded_and_the_reply_relayed_byte_for_byte` | `<module>` | pytest collection |
| 139 | parameter | `booted` | `test_allowed_name_is_forwarded_and_the_reply_relayed_byte_for_byte` | Bound in this function; direct calls indexed on its declaration |
| 149 | function | `test_unbound_reply_is_relayed_byte_for_byte_even_where_our_encoder_would_differ` | `<module>` | pytest collection |
| 149 | parameter | `booted` | `test_unbound_reply_is_relayed_byte_for_byte_even_where_our_encoder_would_differ` | Bound in this function; direct calls indexed on its declaration |
| 163 | function | `forward` | `test_unbound_reply_is_relayed_byte_for_byte_even_where_our_encoder_would_differ` | pfb_dns_proxy.py:18,327,328,330,338 (+8); test_frontend_e2e.py:49,51,166,195,200 (+2); test_hostile.py:76,80; test_integration_unbound.py:95,97; test_no_module.py:53,55,84,88; test_safesearch.py:100,102; test_unbound_clause_shape.py:41,43; pfblockerng.inc:6666,8268,8940,8970,12325 (+1); pfblockerng.sh:886; DnsProxyResolverMoveTest.php:146,147,153,764,770 |
| 163 | parameter | `_wire` | `test_unbound_reply_is_relayed_byte_for_byte_even_where_our_encoder_would_differ.forward` | Bound in this function; direct calls indexed on its declaration |
| 169 | function | `test_forwarded_reply_is_logged_against_the_client_not_the_proxy` | `<module>` | pytest collection |
| 169 | parameter | `booted` | `test_forwarded_reply_is_logged_against_the_client_not_the_proxy` | Bound in this function; direct calls indexed on its declaration |
| 176 | function | `test_cname_chain_reaching_a_blocked_name_gets_the_block_answer` | `<module>` | pytest collection |
| 176 | parameter | `booted` | `test_cname_chain_reaching_a_blocked_name_gets_the_block_answer` | Bound in this function; direct calls indexed on its declaration |
| 187 | function | `test_cname_chain_to_an_allowed_name_is_relayed_unchanged` | `<module>` | pytest collection |
| 187 | parameter | `booted` | `test_cname_chain_to_an_allowed_name_is_relayed_unchanged` | Bound in this function; direct calls indexed on its declaration |
| 192 | function | `test_non_query_opcode_bypasses_the_module_and_goes_to_unbound` | `<module>` | pytest collection |
| 192 | parameter | `booted` | `test_non_query_opcode_bypasses_the_module_and_goes_to_unbound` | Bound in this function; direct calls indexed on its declaration |
| 195 | function | `forward` | `test_non_query_opcode_bypasses_the_module_and_goes_to_unbound` | pfb_dns_proxy.py:18,327,328,330,338 (+8); test_frontend_e2e.py:49,51,163,166,200 (+2); test_hostile.py:76,80; test_integration_unbound.py:95,97; test_no_module.py:53,55,84,88; test_safesearch.py:100,102; test_unbound_clause_shape.py:41,43; pfblockerng.inc:6666,8268,8940,8970,12325 (+1); pfblockerng.sh:886; DnsProxyResolverMoveTest.php:146,147,153,764,770 |
| 195 | parameter | `wire` | `test_non_query_opcode_bypasses_the_module_and_goes_to_unbound.forward` | Bound in this function; direct calls indexed on its declaration |
| 208 | function | `test_header_only_query_without_a_question_gets_formerr` | `<module>` | pytest collection |
| 208 | parameter | `booted` | `test_header_only_query_without_a_question_gets_formerr` | Bound in this function; direct calls indexed on its declaration |
| 214 | function | `test_query_with_a_broken_question_gets_formerr` | `<module>` | pytest collection |
| 214 | parameter | `booted` | `test_query_with_a_broken_question_gets_formerr` | Bound in this function; direct calls indexed on its declaration |
| 219 | function | `test_packets_that_are_not_queries_are_dropped` | `<module>` | pytest collection |
| 219 | parameter | `booted` | `test_packets_that_are_not_queries_are_dropped` | Bound in this function; direct calls indexed on its declaration |
| 227 | function | `test_unbound_not_answering_gives_servfail` | `<module>` | pytest collection |
| 227 | parameter | `booted` | `test_unbound_not_answering_gives_servfail` | Bound in this function; direct calls indexed on its declaration |
| 228 | function | `silent` | `test_unbound_not_answering_gives_servfail` | frontend_constants.py:43; frontend_helpers.py:182,184,231; test_frontend_e2e.py:232,326,329,458; test_hostile.py:153; test_no_module.py:96,100,204,220; test_safesearch.py:52,75,199,207; pfb_unbound.py:718,2949,6013,7321,7619; pfblockerng.inc:1348,1636,4500,5502,5583 (+3); pfblockerng.sh:1045,1799,1800; unboundmodule.py:281,300; pyproject.toml:191,195 |
| 228 | parameter | `_wire` | `test_unbound_not_answering_gives_servfail.silent` | Bound in this function; direct calls indexed on its declaration |
| 236 | function | `test_refused_reply_without_a_question_section_is_relayed_and_logged_as_refused` | `<module>` | pytest collection |
| 236 | parameter | `booted` | `test_refused_reply_without_a_question_section_is_relayed_and_logged_as_refused` | Bound in this function; direct calls indexed on its declaration |
| 240 | function | `forward` | `test_refused_reply_without_a_question_section_is_relayed_and_logged_as_refused` | pfb_dns_proxy.py:18,327,328,330,338 (+8); test_frontend_e2e.py:49,51,163,166,195 (+2); test_hostile.py:76,80; test_integration_unbound.py:95,97; test_no_module.py:53,55,84,88; test_safesearch.py:100,102; test_unbound_clause_shape.py:41,43; pfblockerng.inc:6666,8268,8940,8970,12325 (+1); pfblockerng.sh:886; DnsProxyResolverMoveTest.php:146,147,153,764,770 |
| 240 | parameter | `_wire` | `test_refused_reply_without_a_question_section_is_relayed_and_logged_as_refused.forward` | Bound in this function; direct calls indexed on its declaration |
| 248 | function | `test_unparseable_unbound_reply_gives_servfail` | `<module>` | pytest collection |
| 248 | parameter | `booted` | `test_unparseable_unbound_reply_gives_servfail` | Bound in this function; direct calls indexed on its declaration |
| 249 | function | `garbage` | `test_unparseable_unbound_reply_gives_servfail` | test_connection_limits.py:408; test_dot.py:182; test_frontend_e2e.py:252; pfb_unbound.py:2825; pfblockerng.inc:4500,4512,4652,13884,13885 (+1) |
| 249 | parameter | `_wire` | `test_unparseable_unbound_reply_gives_servfail.garbage` | Bound in this function; direct calls indexed on its declaration |
| 255 | function | `test_module_exception_gives_servfail` | `<module>` | pytest collection |
| 255 | parameter | `booted` | `test_module_exception_gives_servfail` | Bound in this function; direct calls indexed on its declaration |
| 255 | parameter | `monkeypatch` | `test_module_exception_gives_servfail` | Bound in this function; direct calls indexed on its declaration |
| 256 | function | `explode` | `test_module_exception_gives_servfail` | test_frontend_e2e.py:259; pfblockerng.inc:1124,1334,1651,1908,2509 (+57); pfblockerng.sh:583; DnsProxyResolverMoveTest.php:137 |
| 256 | parameter | `_args` | `test_module_exception_gives_servfail.explode` | Bound in this function; direct calls indexed on its declaration |
| 265 | function | `test_module_error_state_gives_servfail` | `<module>` | pytest collection |
| 265 | parameter | `booted` | `test_module_error_state_gives_servfail` | Bound in this function; direct calls indexed on its declaration |
| 265 | parameter | `monkeypatch` | `test_module_error_state_gives_servfail` | Bound in this function; direct calls indexed on its declaration |
| 266 | function | `fail` | `test_module_error_state_gives_servfail` | dot_helpers.py:35; test_connection_limits.py:102,121; test_frontend_e2e.py:270; test_integration_unbound.py:146,176,180,195; test_listen_errors.py:47,78; test_no_module.py:265; test_privilege_drop.py:124,125,152,177; test_unbound_clause_shape.py:84,88,98; test_upstream_observer.py:406; pfb_unbound.py:538,570,632,702,793 (+13); pfblockerng.inc:80,1064,1295,1316,1408 (+54); pfblockerng.sh:654,1743,1767,1788,1804; pfb_python.sh:8,22,41,56,72 (+3); pyproject.toml:193 |
| 266 | parameter | `id` | `test_module_error_state_gives_servfail.fail` | Bound in this function; direct calls indexed on its declaration |
| 266 | parameter | `event` | `test_module_error_state_gives_servfail.fail` | Bound in this function; direct calls indexed on its declaration |
| 266 | parameter | `qstate` | `test_module_error_state_gives_servfail.fail` | Bound in this function; direct calls indexed on its declaration |
| 266 | parameter | `qdata` | `test_module_error_state_gives_servfail.fail` | Bound in this function; direct calls indexed on its declaration |
| 274 | function | `test_restart_next_without_a_planted_cname_referral_gives_servfail` | `<module>` | pytest collection |
| 275 | parameter | `booted` | `test_restart_next_without_a_planted_cname_referral_gives_servfail` | Bound in this function; direct calls indexed on its declaration |
| 275 | parameter | `monkeypatch` | `test_restart_next_without_a_planted_cname_referral_gives_servfail` | Bound in this function; direct calls indexed on its declaration |
| 277 | function | `restart` | `test_restart_next_without_a_planted_cname_referral_gives_servfail` | pfb_dns_proxy.py:403,698; test_frontend_e2e.py:281; test_safesearch.py:3,132,253,257; pfb_unbound.py:569,595,630,632,895 (+19); pfblockerng.inc:4108,4128,9657,10870,11152 (+37); pfblockerng.sh:382 |
| 277 | parameter | `id` | `test_restart_next_without_a_planted_cname_referral_gives_servfail.restart` | Bound in this function; direct calls indexed on its declaration |
| 277 | parameter | `event` | `test_restart_next_without_a_planted_cname_referral_gives_servfail.restart` | Bound in this function; direct calls indexed on its declaration |
| 277 | parameter | `qstate` | `test_restart_next_without_a_planted_cname_referral_gives_servfail.restart` | Bound in this function; direct calls indexed on its declaration |
| 277 | parameter | `qdata` | `test_restart_next_without_a_planted_cname_referral_gives_servfail.restart` | Bound in this function; direct calls indexed on its declaration |
| 285 | function | `test_nxdomain_return_rcode_is_a_bare_nxdomain_even_when_unbound_found_records` | `<module>` | pytest collection |
| 286 | parameter | `booted` | `test_nxdomain_return_rcode_is_a_bare_nxdomain_even_when_unbound_found_records` | Bound in this function; direct calls indexed on its declaration |
| 286 | parameter | `monkeypatch` | `test_nxdomain_return_rcode_is_a_bare_nxdomain_even_when_unbound_found_records` | Bound in this function; direct calls indexed on its declaration |
| 290 | function | `nxdomain_block` | `test_nxdomain_return_rcode_is_a_bare_nxdomain_even_when_unbound_found_records` | test_frontend_e2e.py:297 |
| 290 | parameter | `id` | `test_nxdomain_return_rcode_is_a_bare_nxdomain_even_when_unbound_found_records.nxdomain_block` | Bound in this function; direct calls indexed on its declaration |
| 290 | parameter | `event` | `test_nxdomain_return_rcode_is_a_bare_nxdomain_even_when_unbound_found_records.nxdomain_block` | Bound in this function; direct calls indexed on its declaration |
| 290 | parameter | `qstate` | `test_nxdomain_return_rcode_is_a_bare_nxdomain_even_when_unbound_found_records.nxdomain_block` | Bound in this function; direct calls indexed on its declaration |
| 290 | parameter | `qdata` | `test_nxdomain_return_rcode_is_a_bare_nxdomain_even_when_unbound_found_records.nxdomain_block` | Bound in this function; direct calls indexed on its declaration |
| 291 | If | `event != shim.MODULE_EVENT_MODDONE` | `test_nxdomain_return_rcode_is_a_bare_nxdomain_even_when_unbound_found_records.nxdomain_block` | test_frontend_e2e.py:290,297 |
| 293 | field write | `qstate.return_rcode` | `test_nxdomain_return_rcode_is_a_bare_nxdomain_even_when_unbound_found_records.nxdomain_block` | pfb_dns_proxy.py:366,370,373,381,408; unbound_shim.py:331; test_unbound_shim.py:212; test_upstream_observer.py:159,162; pfb_unbound.py:3569,3570,7305,7344,7425 (+5); unboundmodule.py:362,420 |
| 302 | function | `test_finished_without_any_message_is_servfail` | `<module>` | pytest collection |
| 302 | parameter | `booted` | `test_finished_without_any_message_is_servfail` | Bound in this function; direct calls indexed on its declaration |
| 302 | parameter | `monkeypatch` | `test_finished_without_any_message_is_servfail` | Bound in this function; direct calls indexed on its declaration |
| 303 | function | `finish_empty` | `test_finished_without_any_message_is_servfail` | test_frontend_e2e.py:307 |
| 303 | parameter | `id` | `test_finished_without_any_message_is_servfail.finish_empty` | Bound in this function; direct calls indexed on its declaration |
| 303 | parameter | `event` | `test_finished_without_any_message_is_servfail.finish_empty` | Bound in this function; direct calls indexed on its declaration |
| 303 | parameter | `qstate` | `test_finished_without_any_message_is_servfail.finish_empty` | Bound in this function; direct calls indexed on its declaration |
| 303 | parameter | `qdata` | `test_finished_without_any_message_is_servfail.finish_empty` | Bound in this function; direct calls indexed on its declaration |
| 311 | function | `test_servfail_goes_to_the_servfail_callback_not_the_reply_callback` | `<module>` | pytest collection |
| 312 | parameter | `booted` | `test_servfail_goes_to_the_servfail_callback_not_the_reply_callback` | Bound in this function; direct calls indexed on its declaration |
| 312 | parameter | `monkeypatch` | `test_servfail_goes_to_the_servfail_callback_not_the_reply_callback` | Bound in this function; direct calls indexed on its declaration |
| 316 | function | `recorder` | `test_servfail_goes_to_the_servfail_callback_not_the_reply_callback` | test_frontend_e2e.py:324 |
| 316 | parameter | `kind` | `test_servfail_goes_to_the_servfail_callback_not_the_reply_callback.recorder` | Bound in this function; direct calls indexed on its declaration |
| 317 | function | `record` | `test_servfail_goes_to_the_servfail_callback_not_the_reply_callback.recorder` | dnswire.py:1,265,270,284; test_connection_limits.py:407; test_frontend_e2e.py:321; test_privilege_drop.py:69,85,86,87; test_safesearch.py:164; test_unbound_shim.py:112; pfb_unbound.py:1049,1051,1057,1068,1071 (+33); pfblockerng.inc:79,97,100,102,103 (+45); pfblockerng.sh:804,1603,2206,2228,2329 (+2); unboundmodule.py:85 |
| 317 | parameter | `_args` | `test_servfail_goes_to_the_servfail_callback_not_the_reply_callback.recorder.record` | Bound in this function; direct calls indexed on its declaration |
| 317 | parameter | `_kwargs` | `test_servfail_goes_to_the_servfail_callback_not_the_reply_callback.recorder.record` | Bound in this function; direct calls indexed on its declaration |
| 323 | For | `('reply', 'reply_servfail')` | `test_servfail_goes_to_the_servfail_callback_not_the_reply_callback` | test_frontend_e2e.py:311 |
| 326 | function | `silent` | `test_servfail_goes_to_the_servfail_callback_not_the_reply_callback` | frontend_constants.py:43; frontend_helpers.py:182,184,231; test_frontend_e2e.py:228,232,329,458; test_hostile.py:153; test_no_module.py:96,100,204,220; test_safesearch.py:52,75,199,207; pfb_unbound.py:718,2949,6013,7321,7619; pfblockerng.inc:1348,1636,4500,5502,5583 (+3); pfblockerng.sh:1045,1799,1800; unboundmodule.py:281,300; pyproject.toml:191,195 |
| 326 | parameter | `_wire` | `test_servfail_goes_to_the_servfail_callback_not_the_reply_callback.silent` | Bound in this function; direct calls indexed on its declaration |
| 346 | function | `test_proxy_endpoints_share_one_family_and_drop_scope_ids` | `<module>` | pytest collection |
| 347 | parameter | `client` | `test_proxy_endpoints_share_one_family_and_drop_scope_ids` | Bound in this function; direct calls indexed on its declaration |
| 347 | parameter | `local` | `test_proxy_endpoints_share_one_family_and_drop_scope_ids` | Bound in this function; direct calls indexed on its declaration |
| 347 | parameter | `expected` | `test_proxy_endpoints_share_one_family_and_drop_scope_ids` | Bound in this function; direct calls indexed on its declaration |
| 352 | function | `test_shutdown_gives_back_the_stderr_init_standard_replaced` | `<module>` | pytest collection |
| 353 | parameter | `module_dir` | `test_shutdown_gives_back_the_stderr_init_standard_replaced` | Bound in this function; direct calls indexed on its declaration |
| 353 | parameter | `monkeypatch` | `test_shutdown_gives_back_the_stderr_init_standard_replaced` | Bound in this function; direct calls indexed on its declaration |
| 360 | Try | `Try` | `test_shutdown_gives_back_the_stderr_init_standard_replaced` | test_frontend_e2e.py:352 |
| 367 | function | `test_module_without_a_log_dir_gets_a_stderr_sink_instead_of_recursing` | `<module>` | pytest collection |
| 368 | parameter | `monkeypatch` | `test_module_without_a_log_dir_gets_a_stderr_sink_instead_of_recursing` | Bound in this function; direct calls indexed on its declaration |
| 368 | parameter | `tmp_path` | `test_module_without_a_log_dir_gets_a_stderr_sink_instead_of_recursing` | Bound in this function; direct calls indexed on its declaration |
| 384 | function | `test_parse_hostport_handles_ipv4_ipv6_and_rejects_garbage` | `<module>` | pytest collection |
| 387 | For | `('5353', 'host:port', '127.0.0.1:99999')` | `test_parse_hostport_handles_ipv4_ipv6_and_rejects_garbage` | test_frontend_e2e.py:384 |
| 392 | function | `test_cli_defaults_match_the_documented_contract` | `<module>` | pytest collection |
| 402 | function | `test_udp_and_tcp_listeners_block_locally_and_forward_with_a_proxyv2_header` | `<module>` | pytest collection |
| 402 | parameter | `booted` | `test_udp_and_tcp_listeners_block_locally_and_forward_with_a_proxyv2_header` | Bound in this function; direct calls indexed on its declaration |
| 405 | function | `scenario` | `test_udp_and_tcp_listeners_block_locally_and_forward_with_a_proxyv2_header` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:421,434,451,457,466 (+2); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 409 | Try | `Try` | `test_udp_and_tcp_listeners_block_locally_and_forward_with_a_proxyv2_header.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 422 | For | `(out.udp_blocked, out.tcp_blocked)` | `test_udp_and_tcp_listeners_block_locally_and_forward_with_a_proxyv2_header` | test_frontend_e2e.py:402 |
| 433 | function | `test_tcp_client_connection_reuses_one_upstream_connection_and_header` | `<module>` | pytest collection |
| 433 | parameter | `booted` | `test_tcp_client_connection_reuses_one_upstream_connection_and_header` | Bound in this function; direct calls indexed on its declaration |
| 434 | function | `scenario` | `test_tcp_client_connection_reuses_one_upstream_connection_and_header` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,451,457,466 (+2); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 438 | Try | `Try` | `test_tcp_client_connection_reuses_one_upstream_connection_and_header.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 441 | For | `(1, 2)` | `test_tcp_client_connection_reuses_one_upstream_connection_and_header.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 456 | function | `test_udp_query_unanswered_by_unbound_gets_servfail` | `<module>` | pytest collection |
| 456 | parameter | `booted` | `test_udp_query_unanswered_by_unbound_gets_servfail` | Bound in this function; direct calls indexed on its declaration |
| 457 | function | `scenario` | `test_udp_query_unanswered_by_unbound_gets_servfail` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,466 (+2); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 461 | Try | `Try` | `test_udp_query_unanswered_by_unbound_gets_servfail.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 470 | function | `test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down` | `<module>` | pytest collection |
| 471 | parameter | `module_dir` | `test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down` | Bound in this function; direct calls indexed on its declaration |
| 471 | parameter | `monkeypatch` | `test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down` | Bound in this function; direct calls indexed on its declaration |
| 479 | function | `boot_without_log_files` | `test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down` | test_dot.py:230,235; test_frontend_e2e.py:485; test_listen_errors.py:55,62; test_no_module.py:237,245; test_privilege_drop.py:74,84; test_upstream_observer.py:381,388 |
| 479 | parameter | `directory` | `test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down.boot_without_log_files` | Bound in this function; direct calls indexed on its declaration |
| 490 | function | `scenario` | `test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+2); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 494 | Try | `Try` | `test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |

### tests/dns_proxy/test_hostile.py

| Line | Unit | Name or guard | Owner | Search consumers |
|---|---|---|---|---|
| 36 | binding | `QTC` | `<module>` | test_hostile.py:51,55,62,67,103 (+1) |
| 37 | binding | `ZONE` | `<module>` | test_connection_limits.py:29,195,228,322; test_dot.py:43,238,260; test_frontend_e2e.py:36,66,80,87,97 (+21); test_hostile.py:80,153,281; test_no_module.py:40,77,106,114,115 (+7); test_safesearch.py:39,122,137,147,158 (+10); pfb_unbound.py:4048,4050,4930,5021,5113 (+3); pfblockerng.inc:11832 |
| 38 | binding | `SLOW` | `<module>` | test_hostile.py:93,113 |
| 41 | function | `_hdr` | `<module>` | test_dnswire.py:15,46,50,81,91 (+14); test_hostile.py:51,62,67,103,120 |
| 41 | parameter | `qd` | `_hdr` | Bound in this function; direct calls indexed on its declaration |
| 41 | parameter | `an` | `_hdr` | Bound in this function; direct calls indexed on its declaration |
| 41 | parameter | `ns` | `_hdr` | Bound in this function; direct calls indexed on its declaration |
| 41 | parameter | `ar` | `_hdr` | Bound in this function; direct calls indexed on its declaration |
| 41 | parameter | `flags` | `_hdr` | Bound in this function; direct calls indexed on its declaration |
| 41 | parameter | `qid` | `_hdr` | Bound in this function; direct calls indexed on its declaration |
| 45 | function | `_null_rr` | `<module>` | test_hostile.py:71,120 |
| 45 | parameter | `owner` | `_null_rr` | Bound in this function; direct calls indexed on its declaration |
| 49 | function | `_chain_of_questions` | `<module>` | test_hostile.py:103 |
| 49 | parameter | `count` | `_chain_of_questions` | Bound in this function; direct calls indexed on its declaration |
| 53 | For | `range(count - 1)` | `_chain_of_questions` | test_hostile.py:49,103 |
| 60 | function | `_wide_name_questions` | `<module>` | test_hostile.py:103 |
| 60 | parameter | `count` | `_wide_name_questions` | Bound in this function; direct calls indexed on its declaration |
| 65 | function | `_pointer_chain_rrs` | `<module>` | test_hostile.py:92,97 |
| 65 | parameter | `count` | `_pointer_chain_rrs` | Bound in this function; direct calls indexed on its declaration |
| 69 | For | `range(count)` | `_pointer_chain_rrs` | test_hostile.py:65,92,97 |
| 76 | function | `_resolve_timed` | `<module>` | test_hostile.py:109,121,132,316 |
| 76 | parameter | `booted` | `_resolve_timed` | Bound in this function; direct calls indexed on its declaration |
| 76 | parameter | `wire` | `_resolve_timed` | Bound in this function; direct calls indexed on its declaration |
| 76 | parameter | `forward` | `_resolve_timed` | Bound in this function; direct calls indexed on its declaration |
| 77 | function | `scenario` | `_resolve_timed` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:83,152,173,193,202 (+6); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 89 | function | `test_a_chain_of_200_compression_pointers_is_rejected_in_milliseconds` | `<module>` | pytest collection |
| 96 | function | `test_a_chain_of_100_compression_pointers_is_still_a_name` | `<module>` | pytest collection |
| 106 | function | `test_a_query_without_exactly_one_question_gets_a_header_only_formerr_without_being_parsed` | `<module>` | pytest collection |
| 107 | parameter | `booted` | `test_a_query_without_exactly_one_question_gets_a_header_only_formerr_without_being_parsed` | Bound in this function; direct calls indexed on its declaration |
| 107 | parameter | `bomb` | `test_a_query_without_exactly_one_question_gets_a_header_only_formerr_without_being_parsed` | Bound in this function; direct calls indexed on its declaration |
| 117 | function | `test_a_query_carrying_more_than_8_other_records_gets_a_header_only_formerr` | `<module>` | pytest collection |
| 118 | parameter | `booted` | `test_a_query_carrying_more_than_8_other_records_gets_a_header_only_formerr` | Bound in this function; direct calls indexed on its declaration |
| 118 | parameter | `extra` | `test_a_query_carrying_more_than_8_other_records_gets_a_header_only_formerr` | Bound in this function; direct calls indexed on its declaration |
| 118 | parameter | `formerr` | `test_a_query_carrying_more_than_8_other_records_gets_a_header_only_formerr` | Bound in this function; direct calls indexed on its declaration |
| 130 | function | `test_a_truncated_packet_with_qr_set_is_dropped_not_answered_with_formerr` | `<module>` | pytest collection |
| 130 | parameter | `booted` | `test_a_truncated_packet_with_qr_set_is_dropped_not_answered_with_formerr` | Bound in this function; direct calls indexed on its declaration |
| 138 | type | `_Collector` | `<module>` | test_hostile.py:158; test_no_module.py:62,207 |
| 139 | function | `__init__` | `_Collector` | pfb_dns_proxy.py:298,558,592,600,635; unbound_shim.py:155,169,233,260,309 (+1); frontend_constants.py:60,61; frontend_helpers.py:107,135,182,221,236; test_connection_limits.py:36,37,290; test_hostile.py:336; test_integration_unbound.py:104,156; test_no_module.py:63; pfb_unbound.py:995,1589,3421,3422,6490; unboundmodule.py:425 |
| 140 | field write | `self.replies` | `_Collector.__init__` | pfb_dns_proxy.py:242; frontend_helpers.py:276; test_frontend_e2e.py:440,445,447,451,452; test_hostile.py:143,165,168,173,175 (+5); test_integration_unbound.py:163,471,472; test_no_module.py:64,67,215; pfb_unbound.py:7077 |
| 142 | function | `datagram_received` | `_Collector` | pfb_dns_proxy.py:565,595,604; frontend_helpers.py:228,239; test_hostile.py:343; test_no_module.py:66 |
| 142 | parameter | `data` | `_Collector.datagram_received` | Bound in this function; direct calls indexed on its declaration |
| 142 | parameter | `addr` | `_Collector.datagram_received` | Bound in this function; direct calls indexed on its declaration |
| 146 | function | `test_udp_queries_beyond_the_in_flight_limit_are_dropped_with_one_log_line` | `<module>` | pytest collection |
| 147 | parameter | `booted` | `test_udp_queries_beyond_the_in_flight_limit_are_dropped_with_one_log_line` | Bound in this function; direct calls indexed on its declaration |
| 147 | parameter | `monkeypatch` | `test_udp_queries_beyond_the_in_flight_limit_are_dropped_with_one_log_line` | Bound in this function; direct calls indexed on its declaration |
| 152 | function | `scenario` | `test_udp_queries_beyond_the_in_flight_limit_are_dropped_with_one_log_line` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,173,193,202 (+6); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 162 | Try | `Try` | `test_udp_queries_beyond_the_in_flight_limit_are_dropped_with_one_log_line.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 163 | For | `range(10)` | `test_udp_queries_beyond_the_in_flight_limit_are_dropped_with_one_log_line.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 165 | While | `len(collector.replies) < 4` | `test_udp_queries_beyond_the_in_flight_limit_are_dropped_with_one_log_line.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 179 | function | `test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail` | `<module>` | pytest collection |
| 180 | parameter | `booted` | `test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail` | Bound in this function; direct calls indexed on its declaration |
| 180 | parameter | `monkeypatch` | `test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail` | Bound in this function; direct calls indexed on its declaration |
| 188 | function | `out_of_descriptors` | `test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail` | test_hostile.py:196 |
| 188 | parameter | `factory` | `test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail.out_of_descriptors` | Bound in this function; direct calls indexed on its declaration |
| 188 | parameter | `args` | `test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail.out_of_descriptors` | Bound in this function; direct calls indexed on its declaration |
| 188 | parameter | `kwargs` | `test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail.out_of_descriptors` | Bound in this function; direct calls indexed on its declaration |
| 189 | If | `kwargs.get('remote_addr') == ('127.0.0.1', 9)` | `test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail.out_of_descriptors` | test_hostile.py:188,196 |
| 193 | function | `scenario` | `test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,202 (+6); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 197 | Try | `Try` | `test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 209 | function | `test_a_tcp_client_that_stops_reading_loses_its_connection` | `<module>` | pytest collection |
| 209 | parameter | `booted` | `test_a_tcp_client_that_stops_reading_loses_its_connection` | Bound in this function; direct calls indexed on its declaration |
| 209 | parameter | `monkeypatch` | `test_a_tcp_client_that_stops_reading_loses_its_connection` | Bound in this function; direct calls indexed on its declaration |
| 213 | function | `drain_that_never_finishes_on_the_server_side` | `test_a_tcp_client_that_stops_reading_loses_its_connection` | test_hostile.py:225 |
| 214 | If | `self.get_extra_info('sockname')[1] == server_port` | `test_a_tcp_client_that_stops_reading_loses_its_connection.drain_that_never_finishes_on_the_server_side` | test_hostile.py:213,225 |
| 220 | function | `scenario` | `test_a_tcp_client_that_stops_reading_loses_its_connection` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+6); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 226 | Try | `Try` | `test_a_tcp_client_that_stops_reading_loses_its_connection.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 243 | function | `test_a_hung_test_is_failed_by_the_alarm_instead_of_stalling_the_run` | `<module>` | pytest collection |
| 243 | parameter | `tmp_path` | `test_a_hung_test_is_failed_by_the_alarm_instead_of_stalling_the_run` | Bound in this function; direct calls indexed on its declaration |
| 262 | type | `_AnswersOnceThenCloses` | `<module>` | test_hostile.py:281 |
| 265 | function | `_tcp_client` | `_AnswersOnceThenCloses` | pfb_dns_proxy.py:477,515; frontend_helpers.py:192,204; test_connection_limits.py:40,42,306 |
| 265 | parameter | `reader` | `_AnswersOnceThenCloses._tcp_client` | Bound in this function; direct calls indexed on its declaration |
| 265 | parameter | `writer` | `_AnswersOnceThenCloses._tcp_client` | Bound in this function; direct calls indexed on its declaration |
| 266 | Try | `Try` | `_AnswersOnceThenCloses._tcp_client` | pfb_dns_proxy.py:477,515; frontend_helpers.py:192,204; test_connection_limits.py:40,42,306; test_hostile.py:265 |
| 273 | ExceptHandler | `asyncio.IncompleteReadError` | `_AnswersOnceThenCloses._tcp_client` | pfb_dns_proxy.py:477,515; frontend_helpers.py:192,204; test_connection_limits.py:40,42,306; test_hostile.py:265 |
| 279 | function | `test_an_upstream_tcp_connection_unbound_closed_while_idle_is_reopened_once` | `<module>` | pytest collection |
| 279 | parameter | `booted` | `test_an_upstream_tcp_connection_unbound_closed_while_idle_is_reopened_once` | Bound in this function; direct calls indexed on its declaration |
| 280 | function | `scenario` | `test_an_upstream_tcp_connection_unbound_closed_while_idle_is_reopened_once` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+6); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 284 | Try | `Try` | `test_an_upstream_tcp_connection_unbound_closed_while_idle_is_reopened_once.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 287 | For | `(1, 2)` | `test_an_upstream_tcp_connection_unbound_closed_while_idle_is_reopened_once.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 306 | function | `test_the_question_class_reaches_the_module` | `<module>` | pytest collection |
| 306 | parameter | `booted` | `test_the_question_class_reaches_the_module` | Bound in this function; direct calls indexed on its declaration |
| 306 | parameter | `monkeypatch` | `test_the_question_class_reaches_the_module` | Bound in this function; direct calls indexed on its declaration |
| 310 | function | `spy` | `test_the_question_class_reaches_the_module` | test_dot.py:159,165,202,206; test_frontend_e2e.py:115,119; test_hostile.py:314; test_privilege_drop.py:62,82,83 |
| 310 | parameter | `id` | `test_the_question_class_reaches_the_module.spy` | Bound in this function; direct calls indexed on its declaration |
| 310 | parameter | `event` | `test_the_question_class_reaches_the_module.spy` | Bound in this function; direct calls indexed on its declaration |
| 310 | parameter | `qstate` | `test_the_question_class_reaches_the_module.spy` | Bound in this function; direct calls indexed on its declaration |
| 310 | parameter | `qdata` | `test_the_question_class_reaches_the_module.spy` | Bound in this function; direct calls indexed on its declaration |
| 320 | function | `test_a_name_first_written_beyond_the_14_bit_pointer_range_is_never_a_pointer_target` | `<module>` | pytest collection |
| 330 | binding | `GENUINE` | `<module>` | test_hostile.py:379 |
| 330 | binding | `FORGED` | `<module>` | test_hostile.py:378,391 |
| 333 | type | `_ScriptedUnbound` | `<module>` | test_hostile.py:361 |
| 336 | function | `__init__` | `_ScriptedUnbound` | pfb_dns_proxy.py:298,558,592,600,635; unbound_shim.py:155,169,233,260,309 (+1); frontend_constants.py:60,61; frontend_helpers.py:107,135,182,221,236; test_connection_limits.py:36,37,290; test_hostile.py:139; test_integration_unbound.py:104,156; test_no_module.py:63; pfb_unbound.py:995,1589,3421,3422,6490; unboundmodule.py:425 |
| 336 | parameter | `script` | `_ScriptedUnbound.__init__` | Bound in this function; direct calls indexed on its declaration |
| 337 | field write | `self.script` | `_ScriptedUnbound.__init__` | pfb_upstream_observer.py:2,11,29; test_hostile.py:334,336,345,356,357 (+5); test_integration_unbound.py:75,164,169; test_listen_errors.py:5; test_upstream_observer.py:44,49,93; pfb_unbound.py:65,1555,2295,2364,2371 (+14); pfblockerng.inc:306,1634,1642,1645,2464 (+76); pfblockerng.sh:19,33,95,490,2279 (+2); conftest.py:9; test_smoke_dns_proxy.py:196,197,199,682,710 |
| 338 | field write | `self.transport` | `_ScriptedUnbound.__init__` | pfb_dns_proxy.py:450,456,482,483,492 (+12); frontend_helpers.py:223,225,226,231,232 (+8); test_connection_limits.py:435; test_hostile.py:159,164,170,340,341 (+2); test_integration_unbound.py:452,454,459,461; test_no_module.py:208,212,213,217; pfb_unbound.py:1117,1362,1366,1702,2260 (+3); pfblockerng.inc:446,15208,22071,22760; test_smoke_dns_proxy.py:666,667 |
| 340 | function | `connection_made` | `_ScriptedUnbound` | pfb_dns_proxy.py:562; frontend_helpers.py:225 |
| 340 | parameter | `transport` | `_ScriptedUnbound.connection_made` | Bound in this function; direct calls indexed on its declaration |
| 341 | field write | `self.transport` | `_ScriptedUnbound.connection_made` | pfb_dns_proxy.py:450,456,482,483,492 (+12); frontend_helpers.py:223,225,226,231,232 (+8); test_connection_limits.py:435; test_hostile.py:159,164,170,338,340 (+2); test_integration_unbound.py:452,454,459,461; test_no_module.py:208,212,213,217; pfb_unbound.py:1117,1362,1366,1702,2260 (+3); pfblockerng.inc:446,15208,22071,22760; test_smoke_dns_proxy.py:666,667 |
| 343 | function | `datagram_received` | `_ScriptedUnbound` | pfb_dns_proxy.py:565,595,604; frontend_helpers.py:228,239; test_hostile.py:142; test_no_module.py:66 |
| 343 | parameter | `data` | `_ScriptedUnbound.datagram_received` | Bound in this function; direct calls indexed on its declaration |
| 343 | parameter | `addr` | `_ScriptedUnbound.datagram_received` | Bound in this function; direct calls indexed on its declaration |
| 345 | For | `self.script(dnswire.parse(split_proxy_header(data)[1]))` | `_ScriptedUnbound.datagram_received` | pfb_dns_proxy.py:565,595,604; frontend_helpers.py:228,239; test_hostile.py:142,343; test_no_module.py:66 |
| 349 | function | `_reply_for` | `<module>` | test_hostile.py:378,379,391 |
| 349 | parameter | `query` | `_reply_for` | Bound in this function; direct calls indexed on its declaration |
| 349 | parameter | `qid` | `_reply_for` | Bound in this function; direct calls indexed on its declaration |
| 349 | parameter | `address` | `_reply_for` | Bound in this function; direct calls indexed on its declaration |
| 356 | function | `_asked_over_udp` | `<module>` | test_hostile.py:381,394 |
| 356 | parameter | `booted` | `_asked_over_udp` | Bound in this function; direct calls indexed on its declaration |
| 356 | parameter | `script` | `_asked_over_udp` | Bound in this function; direct calls indexed on its declaration |
| 359 | function | `scenario` | `_asked_over_udp` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+6); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 365 | Try | `Try` | `_asked_over_udp.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 374 | function | `test_upstream_replies_with_another_id_or_under_2_bytes_are_ignored_until_the_right_one_arrives` | `<module>` | pytest collection |
| 375 | parameter | `booted` | `test_upstream_replies_with_another_id_or_under_2_bytes_are_ignored_until_the_right_one_arrives` | Bound in this function; direct calls indexed on its declaration |
| 377 | function | `script` | `test_upstream_replies_with_another_id_or_under_2_bytes_are_ignored_until_the_right_one_arrives` | pfb_upstream_observer.py:2,11,29; test_hostile.py:334,336,337,345,356 (+5); test_integration_unbound.py:75,164,169; test_listen_errors.py:5; test_upstream_observer.py:44,49,93; pfb_unbound.py:65,1555,2295,2364,2371 (+14); pfblockerng.inc:306,1634,1642,1645,2464 (+76); pfblockerng.sh:19,33,95,490,2279 (+2); conftest.py:9; test_smoke_dns_proxy.py:196,197,199,682,710 |
| 377 | parameter | `query` | `test_upstream_replies_with_another_id_or_under_2_bytes_are_ignored_until_the_right_one_arrives.script` | Bound in this function; direct calls indexed on its declaration |
| 387 | function | `test_only_upstream_replies_that_are_not_for_this_query_give_servfail_after_the_timeout` | `<module>` | pytest collection |
| 388 | parameter | `booted` | `test_only_upstream_replies_that_are_not_for_this_query_give_servfail_after_the_timeout` | Bound in this function; direct calls indexed on its declaration |
| 388 | parameter | `kind` | `test_only_upstream_replies_that_are_not_for_this_query_give_servfail_after_the_timeout` | Bound in this function; direct calls indexed on its declaration |
| 390 | function | `script` | `test_only_upstream_replies_that_are_not_for_this_query_give_servfail_after_the_timeout` | pfb_upstream_observer.py:2,11,29; test_hostile.py:334,336,337,345,356 (+5); test_integration_unbound.py:75,164,169; test_listen_errors.py:5; test_upstream_observer.py:44,49,93; pfb_unbound.py:65,1555,2295,2364,2371 (+14); pfblockerng.inc:306,1634,1642,1645,2464 (+76); pfblockerng.sh:19,33,95,490,2279 (+2); conftest.py:9; test_smoke_dns_proxy.py:196,197,199,682,710 |
| 390 | parameter | `query` | `test_only_upstream_replies_that_are_not_for_this_query_give_servfail_after_the_timeout.script` | Bound in this function; direct calls indexed on its declaration |

### tests/dns_proxy/test_integration_unbound.py

| Line | Unit | Name or guard | Owner | Search consumers |
|---|---|---|---|---|
| 43 | binding | `IMAGE` | `<module>` | test_integration_unbound.py:177,178,191; test_unbound_clause_shape.py:20,85,86,89,95 |
| 44 | binding | `DOCKERFILE` | `<module>` | test_integration_unbound.py:178; test_unbound_clause_shape.py:20,86 |
| 49 | binding | `BUILD_TIMEOUT` | `<module>` | test_integration_unbound.py:178; test_unbound_clause_shape.py:20,86 |
| 50 | binding | `ALLOWED_CLIENT` | `<module>` | test_integration_unbound.py:260,261,267,278,288 (+21) |
| 51 | binding | `ALLOWED_CLIENT_TCP` | `<module>` | test_integration_unbound.py:279,287,346,350,369 (+8) |
| 52 | binding | `REFUSED_CLIENT` | `<module>` | test_integration_unbound.py:94,293,294 |
| 53 | binding | `VIP4` | `<module>` | test_dot.py:42,258; test_frontend_e2e.py:35,75,182,423,502; test_integration_unbound.py:265,309,375,473; test_no_module.py:38,279; test_safesearch.py:35,193 |
| 54 | binding | `T` | `<module>` | test_integration_unbound.py:231,232,233; test_upstream_observer.py:33,391,397; pfblockerng.sh:100 |
| 58 | binding | `AUTHORITATIVE` | `<module>` | test_integration_unbound.py:182; pfblockerng.inc:11565 |
| 71 | function | `_conf` | `<module>` | test_integration_unbound.py:185 |
| 71 | parameter | `port` | `_conf` | Bound in this function; direct calls indexed on its declaration |
| 71 | parameter | `authoritative_port` | `_conf` | Bound in this function; direct calls indexed on its declaration |
| 71 | parameter | `observer` | `_conf` | Bound in this function; direct calls indexed on its declaration |
| 77 | IfExp | `observer` | `_conf` | test_integration_unbound.py:71,185 |
| 78 | IfExp | `observer` | `_conf` | test_integration_unbound.py:71,185 |
| 101 | type | `LogTail` | `<module>` | test_integration_unbound.py:157,196; test_unbound_clause_shape.py:20,99 |
| 104 | function | `__init__` | `LogTail` | pfb_dns_proxy.py:298,558,592,600,635; unbound_shim.py:155,169,233,260,309 (+1); frontend_constants.py:60,61; frontend_helpers.py:107,135,182,221,236; test_connection_limits.py:36,37,290; test_hostile.py:139,336; test_integration_unbound.py:156; test_no_module.py:63; pfb_unbound.py:995,1589,3421,3422,6490; unboundmodule.py:425 |
| 104 | parameter | `container` | `LogTail.__init__` | Bound in this function; direct calls indexed on its declaration |
| 105 | field write | `self.lines` | `LogTail.__init__` | test_connection_limits.py:176; test_dot.py:335; test_integration_unbound.py:120,125,130,131,132; test_privilege_drop.py:197; test_unbound_shim.py:78,79,80,81; pfb_unbound.py:225,229,248,252,259 (+17); pfblockerng.inc:278,1666,1685,1716,1720 (+98); pfblockerng.sh:245,633,890,935,1719; test_smoke_dns_proxy.py:369,370,414,416,426 (+13); DnsProxyResolverMoveTest.php:28,134,549,601,616 (+4) |
| 106 | field write | `self._cond` | `LogTail.__init__` | frontend_constants.py:62,65,67,71,72; test_integration_unbound.py:119,121,124,129,130 |
| 107 | field write | `self._proc` | `LogTail.__init__` | test_integration_unbound.py:117,118,135,136 |
| 113 | field write | `self._thread` | `LogTail.__init__` | frontend_helpers.py:143,144,165; test_integration_unbound.py:114,137 |
| 116 | function | `_pump` | `LogTail` | test_integration_unbound.py:113 |
| 118 | For | `self._proc.stdout` | `LogTail._pump` | test_integration_unbound.py:113,116 |
| 123 | function | `mark` | `LogTail` | test_connection_limits.py:422; test_dnswire.py:119,139,161,189; test_dot.py:64,94,182,265; test_frontend_e2e.py:336; test_hostile.py:101,116,386; test_integration_unbound.py:257,267,275,287,303 (+21); test_listen_errors.py:106,175; test_no_module.py:73,276,297; test_privilege_drop.py:34,47,120,130,143 (+2); test_safesearch.py:116,168,199,249; test_upstream_observer.py:122,147,268,279; pfb_unbound.py:2413; pfblockerng.inc:5257,5314,6769,6773,6783 (+2); test_smoke_dns_proxy.py:72,946,995; pyproject.toml:126 |
| 127 | function | `wait_for` | `LogTail` | pfb_dns_proxy.py:539,540,546,625,647 (+2); dot_helpers.py:102,108,109,120; frontend_constants.py:69,72; frontend_helpers.py:255,264,268,269,289 (+2); test_connection_limits.py:63,91,92,99,119 (+4); test_dot.py:247,254; test_frontend_e2e.py:444,445,495,499; test_hostile.py:230,231,290,291; test_integration_unbound.py:130,198,267,287,310 (+8); test_listen_errors.py:84; test_no_module.py:184,187,214,271; test_privilege_drop.py:100,103; test_unbound_clause_shape.py:101; test_upstream_observer.py:305,410 |
| 127 | parameter | `needle` | `LogTail.wait_for` | Bound in this function; direct calls indexed on its declaration |
| 127 | parameter | `since` | `LogTail.wait_for` | Bound in this function; direct calls indexed on its declaration |
| 130 | If | `not self._cond.wait_for(lambda: any((needle in line for line in self.lines[since:])), WATCHDOG)` | `LogTail.wait_for` | pfb_dns_proxy.py:539,540,546,625,647 (+2); dot_helpers.py:102,108,109,120; frontend_constants.py:69,72; frontend_helpers.py:255,264,268,269,289 (+2); test_connection_limits.py:63,91,92,99,119 (+4); test_dot.py:247,254; test_frontend_e2e.py:444,445,495,499; test_hostile.py:230,231,290,291; test_integration_unbound.py:127,198,267,287,310 (+8); test_listen_errors.py:84; test_no_module.py:184,187,214,271; test_privilege_drop.py:100,103; test_unbound_clause_shape.py:101; test_upstream_observer.py:305,410 |
| 134 | function | `close` | `LogTail` | pfb_dns_proxy.py:194,197,222,454,489 (+12); pfb_upstream_observer.py:62; dot_helpers.py:112; frontend_helpers.py:53,163,170,200,201 (+6); test_connection_limits.py:96,130,147,167,203 (+9); test_frontend_e2e.py:446; test_hostile.py:170,232,276,292,293 (+1); test_integration_unbound.py:194,202,203; test_no_module.py:192,194,217; test_privilege_drop.py:243; test_unbound_clause_shape.py:105; test_upstream_observer.py:69; pfb_unbound.py:739,959,984,1016,1031 (+19); pfblockerng.inc:5396,5488,5500,7437,14075 (+5); pfblockerng.sh:1329,1377,1381,1404,1435 (+1); conftest.py:37 |
| 140 | function | `_docker` | `<module>` | test_integration_unbound.py:174,177,178,189,201; test_unbound_clause_shape.py:20,70,82,85,86 (+3) |
| 140 | parameter | `stdin` | `_docker` | Bound in this function; direct calls indexed on its declaration |
| 140 | parameter | `timeout` | `_docker` | Bound in this function; direct calls indexed on its declaration |
| 140 | parameter | `args` | `_docker` | Bound in this function; direct calls indexed on its declaration |
| 141 | Try | `Try` | `_docker` | test_integration_unbound.py:140,174,177,178,189 (+1); test_unbound_clause_shape.py:20,70,82,85,86 (+3) |
| 145 | ExceptHandler | `FileNotFoundError` | `_docker` | test_integration_unbound.py:140,174,177,178,189 (+1); test_unbound_clause_shape.py:20,70,82,85,86 (+3) |
| 149 | function | `_free_port` | `<module>` | test_integration_unbound.py:183,360,419 |
| 155 | type | `RunningUnbound` | `<module>` | test_integration_unbound.py:173,199,207,213,222 (+16) |
| 156 | function | `__init__` | `RunningUnbound` | pfb_dns_proxy.py:298,558,592,600,635; unbound_shim.py:155,169,233,260,309 (+1); frontend_constants.py:60,61; frontend_helpers.py:107,135,182,221,236; test_connection_limits.py:36,37,290; test_hostile.py:139,336; test_integration_unbound.py:104; test_no_module.py:63; pfb_unbound.py:995,1589,3421,3422,6490; unboundmodule.py:425 |
| 157 | parameter | `port` | `RunningUnbound.__init__` | Bound in this function; direct calls indexed on its declaration |
| 157 | parameter | `tail` | `RunningUnbound.__init__` | Bound in this function; direct calls indexed on its declaration |
| 157 | parameter | `authoritative` | `RunningUnbound.__init__` | Bound in this function; direct calls indexed on its declaration |
| 157 | parameter | `conf_dir` | `RunningUnbound.__init__` | Bound in this function; direct calls indexed on its declaration |
| 157 | parameter | `observed` | `RunningUnbound.__init__` | Bound in this function; direct calls indexed on its declaration |
| 159 | field write | `self.port` | `RunningUnbound.__init__` | pfb_dns_proxy.py:3,10,21,37,42 (+17); pfsense_dot.py:4,30,84,86; unbound_shim.py:294; frontend_helpers.py:45,50,58,59,60 (+14); test_connection_limits.py:196,229,323; test_dot.py:61,71,137,222,224 (+6); test_frontend_e2e.py:387,394,396,407,436 (+1); test_hostile.py:155,282; test_integration_unbound.py:71,72,81,82,157 (+12); test_listen_errors.py:31,39,101,122,134 (+7); test_no_module.py:128,161,178,205,256 (+2); test_privilege_drop.py:2,92,220,224,226 (+3); test_proxyv2.py:10; test_safesearch.py:270; test_unbound_clause_shape.py:3,4,6,35,62 (+5); test_unbound_shim.py:136; test_upstream_observer.py:392; pfblockerng.inc:692,743,744,752,753 (+113); pfblockerng.sh:388; test_smoke_dns_proxy.py:3,22,24,94,102 (+19); DnsProxyResolverMoveTest.php:10,11,12,31,89 (+52) |
| 160 | field write | `self.tail` | `RunningUnbound.__init__` | test_integration_unbound.py:157,196,198,199,202 (+20); test_unbound_clause_shape.py:99,101,105; pfb_unbound.py:302,316,317,323,330 (+11); pfblockerng.inc:212,214,278,280,1667 (+33); pfblockerng.sh:55,1490,1865,2122,2394 (+2); test_smoke_dns_proxy.py:370,423,463 |
| 161 | field write | `self.authoritative` | `RunningUnbound.__init__` | unbound_shim.py:161,245; frontend_constants.py:36; test_integration_unbound.py:56,157,162,163,182 (+7); test_unbound_shim.py:262; pfb_unbound.py:555,565,590,2558,2567; pfblockerng.inc:790,5884,5941,6226,6337 (+1); unboundmodule.py:103,237,282,283,304 (+4) |
| 162 | field write | `self.zone` | `RunningUnbound.__init__` | frontend_helpers.py:107,108,119,129; test_integration_unbound.py:56,57,386,463; pfb_unbound.py:554,797,1395,1453,2558 (+23); pfblockerng.inc:11552,14126,14128; pfblockerng.sh:174,1617 |
| 163 | field write | `self.verdicts` | `RunningUnbound.__init__` | frontend_helpers.py:103,109,116; test_integration_unbound.py:574,575,598,599,618 (+2); pfb_unbound.py:2504,2505,2506,2509; pfblockerng.inc:1904,2016 |
| 164 | field write | `self.observed` | `RunningUnbound.__init__` | test_integration_unbound.py:157,236,504; test_no_module.py:292,294; pfb_unbound.py:549; pfblockerng.inc:13505,15401 |
| 165 | field write | `self.conf_dir` | `RunningUnbound.__init__` | test_integration_unbound.py:157,170,184,185,187 (+2); test_unbound_clause_shape.py:80,81,89,95 |
| 168 | function | `socket_path` | `RunningUnbound` | test_integration_unbound.py:237 |
| 173 | function | `_run_unbound` | `<module>` | test_integration_unbound.py:209,215 |
| 173 | parameter | `tmp_path_factory` | `_run_unbound` | Bound in this function; direct calls indexed on its declaration |
| 173 | parameter | `observer` | `_run_unbound` | Bound in this function; direct calls indexed on its declaration |
| 175 | If | `probe.returncode != 0` | `_run_unbound` | test_integration_unbound.py:173,209,215 |
| 177 | If | `_docker('image', 'inspect', IMAGE).returncode != 0` | `_run_unbound` | test_integration_unbound.py:173,209,215 |
| 179 | If | `build.returncode != 0` | `_run_unbound` | test_integration_unbound.py:173,209,215 |
| 186 | If | `observer` | `_run_unbound` | test_integration_unbound.py:173,209,215 |
| 193 | If | `run.returncode != 0` | `_run_unbound` | test_integration_unbound.py:173,209,215 |
| 197 | Try | `Try` | `_run_unbound` | test_integration_unbound.py:173,209,215 |
| 207 | function | `unbound` | `<module>` | pfb_dns_proxy.py:7,13,41,43,676; pfb_upstream_observer.py:18,19; pfsense_dot.py:3,4,72,73,74 (+4); conftest.py:22; dot_helpers.py:76,78,83; frontend_helpers.py:135,136,155,182,183 (+2); test_dot.py:97,98,99,144; test_frontend_e2e.py:66,68,76,87,88 (+20); test_hostile.py:270; test_integration_unbound.py:46,162,163,184,185 (+56); test_no_module.py:302; test_privilege_drop.py:41; test_safesearch.py:109,110,122,123,131 (+26); test_unbound_clause_shape.py:5,81,90,91,95 (+1); pfb_unbound.py:1606,1735,1736,1749,1756 (+5); pfblockerng.inc:299,300,302,321,322 (+149); pfblockerng.sh:370,371,372,373,397 (+3); unboundmodule.py:277,348; test_smoke_dns_proxy.py:8,23,38,91,103 (+32); DnsProxyResolverMoveTest.php:80,84,96,98,101 (+35) |
| 207 | parameter | `tmp_path_factory` | `unbound` | Bound in this function; direct calls indexed on its declaration |
| 213 | function | `observed_unbound` | `<module>` | test_integration_unbound.py:571,574,575,582,594 (+8) |
| 213 | parameter | `tmp_path_factory` | `observed_unbound` | Bound in this function; direct calls indexed on its declaration |
| 218 | binding | `AUTHORITATIVE_DELAY` | `<module>` | test_integration_unbound.py:223 |
| 222 | function | `slow_authoritative` | `<module>` | test_integration_unbound.py:454 |
| 222 | parameter | `unbound` | `slow_authoritative` | Bound in this function; direct calls indexed on its declaration |
| 224 | Try | `Try` | `slow_authoritative` | test_integration_unbound.py:222,454 |
| 230 | function | `_through_frontend` | `<module>` | test_integration_unbound.py:264,282,297,308,323 (+6) |
| 231 | parameter | `booted` | `_through_frontend` | Bound in this function; direct calls indexed on its declaration |
| 231 | parameter | `unbound` | `_through_frontend` | Bound in this function; direct calls indexed on its declaration |
| 231 | parameter | `scenario` | `_through_frontend` | Bound in this function; direct calls indexed on its declaration |
| 233 | function | `main` | `_through_frontend` | pfb_dns_proxy.py:765,775; test_integration_unbound.py:243,364,374,394,404 (+2); test_listen_errors.py:206; test_privilege_drop.py:126,153; pfb_unbound.py:3035; pfblockerng.inc:278,5521,5529,5585,9570 (+4) |
| 236 | If | `unbound.observed` | `_through_frontend.main` | pfb_dns_proxy.py:765,775; test_integration_unbound.py:233,243,364,374,394 (+3); test_listen_errors.py:206; test_privilege_drop.py:126,153; pfb_unbound.py:3035; pfblockerng.inc:278,5521,5529,5585,9570 (+4) |
| 238 | Try | `Try` | `_through_frontend.main` | pfb_dns_proxy.py:765,775; test_integration_unbound.py:233,243,364,374,394 (+3); test_listen_errors.py:206; test_privilege_drop.py:126,153; pfb_unbound.py:3035; pfblockerng.inc:278,5521,5529,5585,9570 (+4) |
| 246 | function | `_answers` | `<module>` | test_frontend_e2e.py:54,75,131,145,182 (+2); test_integration_unbound.py:265,266,286,309,324 (+8); test_safesearch.py:105,130,138,193,209 (+3) |
| 246 | parameter | `wire` | `_answers` | Bound in this function; direct calls indexed on its declaration |
| 250 | function | `_dnsbl_rows` | `<module>` | test_integration_unbound.py:269,311,380,481,558; test_smoke_dns_proxy.py:431,438,768,805,844 (+3) |
| 250 | parameter | `booted` | `_dnsbl_rows` | Bound in this function; direct calls indexed on its declaration |
| 254 | function | `test_blocked_name_is_answered_by_the_proxy_and_unbound_never_logs_it` | `<module>` | pytest collection |
| 255 | parameter | `booted` | `test_blocked_name_is_answered_by_the_proxy_and_unbound_never_logs_it` | Bound in this function; direct calls indexed on its declaration |
| 255 | parameter | `unbound` | `test_blocked_name_is_answered_by_the_proxy_and_unbound_never_logs_it` | Bound in this function; direct calls indexed on its declaration |
| 259 | function | `scenario` | `test_blocked_name_is_answered_by_the_proxy_and_unbound_never_logs_it` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,264,277,282 (+18); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 259 | parameter | `server` | `test_blocked_name_is_answered_by_the_proxy_and_unbound_never_logs_it.scenario` | Bound in this function; direct calls indexed on its declaration |
| 272 | function | `test_allowed_name_carries_unbounds_answer_and_unbounds_log_shows_the_real_client` | `<module>` | pytest collection |
| 273 | parameter | `booted` | `test_allowed_name_carries_unbounds_answer_and_unbounds_log_shows_the_real_client` | Bound in this function; direct calls indexed on its declaration |
| 273 | parameter | `unbound` | `test_allowed_name_carries_unbounds_answer_and_unbounds_log_shows_the_real_client` | Bound in this function; direct calls indexed on its declaration |
| 277 | function | `scenario` | `test_allowed_name_carries_unbounds_answer_and_unbounds_log_shows_the_real_client` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,282 (+18); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 277 | parameter | `server` | `test_allowed_name_carries_unbounds_answer_and_unbounds_log_shows_the_real_client.scenario` | Bound in this function; direct calls indexed on its declaration |
| 283 | For | `(udp, tcp)` | `test_allowed_name_carries_unbounds_answer_and_unbounds_log_shows_the_real_client` | test_integration_unbound.py:272 |
| 291 | function | `test_client_in_a_refused_subnet_gets_refused_through_the_proxy` | `<module>` | pytest collection |
| 291 | parameter | `booted` | `test_client_in_a_refused_subnet_gets_refused_through_the_proxy` | Bound in this function; direct calls indexed on its declaration |
| 291 | parameter | `unbound` | `test_client_in_a_refused_subnet_gets_refused_through_the_proxy` | Bound in this function; direct calls indexed on its declaration |
| 292 | function | `scenario` | `test_client_in_a_refused_subnet_gets_refused_through_the_proxy` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+18); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 292 | parameter | `server` | `test_client_in_a_refused_subnet_gets_refused_through_the_proxy.scenario` | Bound in this function; direct calls indexed on its declaration |
| 302 | function | `test_cname_chain_reaching_a_blocked_name_gets_the_block_answer` | `<module>` | pytest collection |
| 302 | parameter | `booted` | `test_cname_chain_reaching_a_blocked_name_gets_the_block_answer` | Bound in this function; direct calls indexed on its declaration |
| 302 | parameter | `unbound` | `test_cname_chain_reaching_a_blocked_name_gets_the_block_answer` | Bound in this function; direct calls indexed on its declaration |
| 305 | function | `scenario` | `test_cname_chain_reaching_a_blocked_name_gets_the_block_answer` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+18); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 305 | parameter | `server` | `test_cname_chain_reaching_a_blocked_name_gets_the_block_answer.scenario` | Bound in this function; direct calls indexed on its declaration |
| 315 | function | `test_safesearch_cname_redirect_gives_the_client_the_cname_and_the_chased_address` | `<module>` | pytest collection |
| 316 | parameter | `ss_booted` | `test_safesearch_cname_redirect_gives_the_client_the_cname_and_the_chased_address` | Bound in this function; direct calls indexed on its declaration |
| 316 | parameter | `unbound` | `test_safesearch_cname_redirect_gives_the_client_the_cname_and_the_chased_address` | Bound in this function; direct calls indexed on its declaration |
| 320 | function | `scenario` | `test_safesearch_cname_redirect_gives_the_client_the_cname_and_the_chased_address` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+18); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 320 | parameter | `server` | `test_safesearch_cname_redirect_gives_the_client_the_cname_and_the_chased_address.scenario` | Bound in this function; direct calls indexed on its declaration |
| 340 | function | `test_safesearch_target_without_an_address_gets_the_modules_baked_address` | `<module>` | pytest collection |
| 341 | parameter | `ss_booted` | `test_safesearch_target_without_an_address_gets_the_modules_baked_address` | Bound in this function; direct calls indexed on its declaration |
| 341 | parameter | `unbound` | `test_safesearch_target_without_an_address_gets_the_modules_baked_address` | Bound in this function; direct calls indexed on its declaration |
| 341 | parameter | `name` | `test_safesearch_target_without_an_address_gets_the_modules_baked_address` | Bound in this function; direct calls indexed on its declaration |
| 341 | parameter | `target` | `test_safesearch_target_without_an_address_gets_the_modules_baked_address` | Bound in this function; direct calls indexed on its declaration |
| 341 | parameter | `baked` | `test_safesearch_target_without_an_address_gets_the_modules_baked_address` | Bound in this function; direct calls indexed on its declaration |
| 345 | function | `scenario` | `test_safesearch_target_without_an_address_gets_the_modules_baked_address` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+18); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 345 | parameter | `server` | `test_safesearch_target_without_an_address_gets_the_modules_baked_address.scenario` | Bound in this function; direct calls indexed on its declaration |
| 353 | function | `test_dot_client_gets_dnsbl_and_unbound_answers_and_unbounds_log_shows_the_tls_client` | `<module>` | pytest collection |
| 354 | parameter | `booted` | `test_dot_client_gets_dnsbl_and_unbound_answers_and_unbounds_log_shows_the_tls_client` | Bound in this function; direct calls indexed on its declaration |
| 354 | parameter | `unbound` | `test_dot_client_gets_dnsbl_and_unbound_answers_and_unbounds_log_shows_the_tls_client` | Bound in this function; direct calls indexed on its declaration |
| 354 | parameter | `tmp_path` | `test_dot_client_gets_dnsbl_and_unbound_answers_and_unbounds_log_shows_the_tls_client` | Bound in this function; direct calls indexed on its declaration |
| 364 | function | `main` | `test_dot_client_gets_dnsbl_and_unbound_answers_and_unbounds_log_shows_the_tls_client` | pfb_dns_proxy.py:765,775; test_integration_unbound.py:233,243,374,394,404 (+2); test_listen_errors.py:206; test_privilege_drop.py:126,153; pfb_unbound.py:3035; pfblockerng.inc:278,5521,5529,5585,9570 (+4) |
| 367 | Try | `Try` | `test_dot_client_gets_dnsbl_and_unbound_answers_and_unbounds_log_shows_the_tls_client.main` | pfb_dns_proxy.py:765,775; test_integration_unbound.py:233,243,364,374,394 (+3); test_listen_errors.py:206; test_privilege_drop.py:126,153; pfb_unbound.py:3035; pfblockerng.inc:278,5521,5529,5585,9570 (+4) |
| 389 | function | `test_without_a_module_a_listed_name_is_answered_by_unbound_and_its_log_shows_the_real_client` | `<module>` | pytest collection |
| 390 | parameter | `unbound` | `test_without_a_module_a_listed_name_is_answered_by_unbound_and_its_log_shows_the_real_client` | Bound in this function; direct calls indexed on its declaration |
| 394 | function | `main` | `test_without_a_module_a_listed_name_is_answered_by_unbound_and_its_log_shows_the_real_client` | pfb_dns_proxy.py:765,775; test_integration_unbound.py:233,243,364,374,404 (+2); test_listen_errors.py:206; test_privilege_drop.py:126,153; pfb_unbound.py:3035; pfblockerng.inc:278,5521,5529,5585,9570 (+4) |
| 397 | Try | `Try` | `test_without_a_module_a_listed_name_is_answered_by_unbound_and_its_log_shows_the_real_client.main` | pfb_dns_proxy.py:765,775; test_integration_unbound.py:233,243,364,374,394 (+3); test_listen_errors.py:206; test_privilege_drop.py:126,153; pfb_unbound.py:3035; pfblockerng.inc:278,5521,5529,5585,9570 (+4) |
| 405 | For | `(udp, tcp)` | `test_without_a_module_a_listed_name_is_answered_by_unbound_and_its_log_shows_the_real_client` | test_integration_unbound.py:389 |
| 412 | function | `test_without_a_module_dot_forwards_a_listed_name_and_unbounds_log_shows_the_tls_client` | `<module>` | pytest collection |
| 413 | parameter | `unbound` | `test_without_a_module_dot_forwards_a_listed_name_and_unbounds_log_shows_the_tls_client` | Bound in this function; direct calls indexed on its declaration |
| 413 | parameter | `tmp_path` | `test_without_a_module_dot_forwards_a_listed_name_and_unbounds_log_shows_the_tls_client` | Bound in this function; direct calls indexed on its declaration |
| 423 | function | `main` | `test_without_a_module_dot_forwards_a_listed_name_and_unbounds_log_shows_the_tls_client` | pfb_dns_proxy.py:765,775; test_integration_unbound.py:233,243,364,374,394 (+2); test_listen_errors.py:206; test_privilege_drop.py:126,153; pfb_unbound.py:3035; pfblockerng.inc:278,5521,5529,5585,9570 (+4) |
| 426 | Try | `Try` | `test_without_a_module_dot_forwards_a_listed_name_and_unbounds_log_shows_the_tls_client.main` | pfb_dns_proxy.py:765,775; test_integration_unbound.py:233,243,364,374,394 (+3); test_listen_errors.py:206; test_privilege_drop.py:126,153; pfb_unbound.py:3035; pfblockerng.inc:278,5521,5529,5585,9570 (+4) |
| 436 | function | `test_the_real_process_starts_with_no_pfb_unbound_py_and_forwards_to_a_real_unbound` | `<module>` | pytest collection |
| 437 | parameter | `unbound` | `test_the_real_process_starts_with_no_pfb_unbound_py_and_forwards_to_a_real_unbound` | Bound in this function; direct calls indexed on its declaration |
| 437 | parameter | `tmp_path` | `test_the_real_process_starts_with_no_pfb_unbound_py_and_forwards_to_a_real_unbound` | Bound in this function; direct calls indexed on its declaration |
| 448 | binding | `ROUNDS` | `<module>` | test_integration_unbound.py:461 |
| 453 | function | `test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer` | `<module>` | pytest collection |
| 454 | parameter | `gp_booted` | `test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer` | Bound in this function; direct calls indexed on its declaration |
| 454 | parameter | `unbound` | `test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer` | Bound in this function; direct calls indexed on its declaration |
| 454 | parameter | `slow_authoritative` | `test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer` | Bound in this function; direct calls indexed on its declaration |
| 454 | parameter | `transport` | `test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer` | Bound in this function; direct calls indexed on its declaration |
| 454 | parameter | `filtered_first` | `test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer` | Bound in this function; direct calls indexed on its declaration |
| 459 | IfExp | `transport == 'udp'` | `test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer` | test_integration_unbound.py:453 |
| 460 | IfExp | `filtered_first` | `test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer` | test_integration_unbound.py:453 |
| 462 | For | `names` | `test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer` | test_integration_unbound.py:453 |
| 466 | function | `scenario` | `test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+18); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 466 | parameter | `server` | `test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer.scenario` | Bound in this function; direct calls indexed on its declaration |
| 471 | For | `zip(names, rounds, strict=True)` | `test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer` | test_integration_unbound.py:453 |
| 478 | For | `clients` | `test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer` | test_integration_unbound.py:453 |
| 490 | binding | `NXDOMAIN` | `<module>` | pfb_dns_proxy.py:366; test_frontend_e2e.py:293; test_integration_unbound.py:67,494,506,507,508 (+11); test_upstream_observer.py:35,211; pfb_unbound.py:1984,2558,2566,2567,3561 (+10); pfblockerng.inc:17846; pfblockerng.sh:1720; test_smoke_dns_proxy.py:757,759,765 |
| 490 | binding | `SERVFAIL` | `<module>` | pfb_dns_proxy.py:15,27,366,401,403 (+1); test_hostile.py:175; test_integration_unbound.py:501,544; test_no_module.py:311; test_safesearch.py:65; pfb_unbound.py:7346,7355; unboundmodule.py:141,181,224 |
| 490 | binding | `REFUSED` | `<module>` | pfb_dns_proxy.py:366; unbound_shim.py:250; test_frontend_e2e.py:237; test_integration_unbound.py:501,541; pfblockerng.inc:12236; test_smoke_dns_proxy.py:30,815 |
| 491 | binding | `EDE_BLOCKED` | `<module>` | test_integration_unbound.py:494,511,514,517,519 (+7); pfb_unbound.py:2528,2574 |
| 491 | binding | `EDE_CENSORED` | `<module>` | test_integration_unbound.py:533,536 |
| 491 | binding | `EDE_FILTERED` | `<module>` | test_integration_unbound.py:521,524,527; pfb_unbound.py:2529,2576 |
| 492 | binding | `NULL_ADDRESS` | `<module>` | test_integration_unbound.py:517,524,538 |
| 493 | binding | `REAL_ADDRESS` | `<module>` | test_integration_unbound.py:536,539 |
| 494 | binding | `SENTINEL` | `<module>` | test_integration_unbound.py:575,599,619; pfb_unbound.py:1734; pfblockerng.inc:11253 |
| 498 | type | `Signature` | `<module>` | test_integration_unbound.py:506,507,508,509,510 (+14) |
| 499 | field | `verdict` | `Signature` | frontend_helpers.py:87,88,89,91,95 (+4); test_integration_unbound.py:458,504,574,651,656 (+1); pfb_unbound.py:2276,2483,2608,2614,2617 (+28); pfblockerng.inc:1667,1694,1701,1883,1946 (+19); pfblockerng.sh:2387; test_smoke_dns_proxy.py:161,333,337,340,343; pyproject.toml:57 |
| 500 | field | `block` | `Signature` | pfb_dns_proxy.py:422; pfb_upstream_observer.py:11,20; unbound_shim.py:1,360; frontend_helpers.py:326; test_dot.py:312; test_frontend_e2e.py:293; test_hostile.py:124; test_integration_unbound.py:458,480,585,588,608 (+3); test_no_module.py:311; test_privilege_drop.py:248; test_unbound_shim.py:25; test_upstream_observer.py:1,4,228,234,288; pfb_unbound.py:445,797,816,1666,1676 (+117); pfblockerng.inc:595,597,710,711,712 (+79); pfblockerng.sh:66,540,903,915,923 (+12); conftest.py:13; unboundmodule.py:8; test_smoke_dns_proxy.py:96,644,722,755; DnsProxyResolverMoveTest.php:28,31,147,210,301 (+24); pyproject.toml:134 |
| 501 | field | `retried` | `Signature` | test_integration_unbound.py:590 |
| 505 | binding | `SIGNATURES` | `<module>` | test_integration_unbound.py:569 |
| 551 | function | `_fresh` | `<module>` | test_integration_unbound.py:573,596,617,661 |
| 551 | parameter | `prefix` | `_fresh` | Bound in this function; direct calls indexed on its declaration |
| 556 | function | `_upstream_blocks` | `<module>` | test_integration_unbound.py:565,584,609,610,635; test_upstream_observer.py:187,194,213,219,224 (+5) |
| 556 | parameter | `booted` | `_upstream_blocks` | Bound in this function; direct calls indexed on its declaration |
| 556 | parameter | `name` | `_upstream_blocks` | Bound in this function; direct calls indexed on its declaration |
| 562 | function | `_logged_through` | `<module>` | test_integration_unbound.py:580,605,630 |
| 562 | parameter | `booted` | `_logged_through` | Bound in this function; direct calls indexed on its declaration |
| 562 | parameter | `name` | `_logged_through` | Bound in this function; direct calls indexed on its declaration |
| 570 | function | `test_each_upstream_signature_is_logged_as_the_module_logs_it_inside_unbound` | `<module>` | pytest collection |
| 571 | parameter | `fwd_booted` | `test_each_upstream_signature_is_logged_as_the_module_logs_it_inside_unbound` | Bound in this function; direct calls indexed on its declaration |
| 571 | parameter | `observed_unbound` | `test_each_upstream_signature_is_logged_as_the_module_logs_it_inside_unbound` | Bound in this function; direct calls indexed on its declaration |
| 571 | parameter | `signature` | `test_each_upstream_signature_is_logged_as_the_module_logs_it_inside_unbound` | Bound in this function; direct calls indexed on its declaration |
| 571 | parameter | `edns` | `test_each_upstream_signature_is_logged_as_the_module_logs_it_inside_unbound` | Bound in this function; direct calls indexed on its declaration |
| 577 | function | `scenario` | `test_each_upstream_signature_is_logged_as_the_module_logs_it_inside_unbound` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+18); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 577 | parameter | `server` | `test_each_upstream_signature_is_logged_as_the_module_logs_it_inside_unbound.scenario` | Bound in this function; direct calls indexed on its declaration |
| 585 | If | `signature.block is None` | `test_each_upstream_signature_is_logged_as_the_module_logs_it_inside_unbound` | test_integration_unbound.py:570 |
| 593 | function | `test_an_upstream_block_is_logged_for_the_client_that_asked_over_udp_and_over_tcp` | `<module>` | pytest collection |
| 594 | parameter | `fwd_booted` | `test_an_upstream_block_is_logged_for_the_client_that_asked_over_udp_and_over_tcp` | Bound in this function; direct calls indexed on its declaration |
| 594 | parameter | `observed_unbound` | `test_an_upstream_block_is_logged_for_the_client_that_asked_over_udp_and_over_tcp` | Bound in this function; direct calls indexed on its declaration |
| 597 | For | `(udp_name, tcp_name)` | `test_an_upstream_block_is_logged_for_the_client_that_asked_over_udp_and_over_tcp` | test_integration_unbound.py:593 |
| 601 | function | `scenario` | `test_an_upstream_block_is_logged_for_the_client_that_asked_over_udp_and_over_tcp` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+18); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 601 | parameter | `server` | `test_an_upstream_block_is_logged_for_the_client_that_asked_over_udp_and_over_tcp.scenario` | Bound in this function; direct calls indexed on its declaration |
| 613 | function | `test_an_upstream_block_is_logged_once_when_unbound_fetched_it_not_for_each_client_it_answers` | `<module>` | pytest collection |
| 614 | parameter | `fwd_booted` | `test_an_upstream_block_is_logged_once_when_unbound_fetched_it_not_for_each_client_it_answers` | Bound in this function; direct calls indexed on its declaration |
| 614 | parameter | `observed_unbound` | `test_an_upstream_block_is_logged_once_when_unbound_fetched_it_not_for_each_client_it_answers` | Bound in this function; direct calls indexed on its declaration |
| 622 | function | `asked_upstream` | `test_an_upstream_block_is_logged_once_when_unbound_fetched_it_not_for_each_client_it_answers` | test_integration_unbound.py:627,634 |
| 625 | function | `scenario` | `test_an_upstream_block_is_logged_once_when_unbound_fetched_it_not_for_each_client_it_answers` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+18); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 625 | parameter | `server` | `test_an_upstream_block_is_logged_once_when_unbound_fetched_it_not_for_each_client_it_answers.scenario` | Bound in this function; direct calls indexed on its declaration |
| 638 | function | `_ede_codes` | `<module>` | test_integration_unbound.py:668 |
| 638 | parameter | `message` | `_ede_codes` | Bound in this function; direct calls indexed on its declaration |
| 640 | For | `message.additional` | `_ede_codes` | test_integration_unbound.py:638,668 |
| 641 | IfExp | `rr.rtype == dnswire.TYPE_OPT` | `_ede_codes` | test_integration_unbound.py:638,668 |
| 642 | While | `len(data) >= 4` | `_ede_codes` | test_integration_unbound.py:638,668 |
| 644 | If | `code == 15` | `_ede_codes` | test_integration_unbound.py:638,668 |
| 655 | function | `test_unbound_hides_the_upstream_signals_from_the_proxy_which_is_why_the_observer_exists` | `<module>` | pytest collection |
| 656 | parameter | `fwd_booted` | `test_unbound_hides_the_upstream_signals_from_the_proxy_which_is_why_the_observer_exists` | Bound in this function; direct calls indexed on its declaration |
| 656 | parameter | `unbound` | `test_unbound_hides_the_upstream_signals_from_the_proxy_which_is_why_the_observer_exists` | Bound in this function; direct calls indexed on its declaration |
| 656 | parameter | `verdict` | `test_unbound_hides_the_upstream_signals_from_the_proxy_which_is_why_the_observer_exists` | Bound in this function; direct calls indexed on its declaration |
| 664 | function | `scenario` | `test_unbound_hides_the_upstream_signals_from_the_proxy_which_is_why_the_observer_exists` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+18); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 664 | parameter | `server` | `test_unbound_hides_the_upstream_signals_from_the_proxy_which_is_why_the_observer_exists.scenario` | Bound in this function; direct calls indexed on its declaration |

### tests/dns_proxy/test_listen_errors.py

| Line | Unit | Name or guard | Owner | Search consumers |
|---|---|---|---|---|
| 29 | binding | `IN_USE` | `<module>` | test_listen_errors.py:101,134,153,172,209 (+1) |
| 30 | binding | `NOT_ON_THIS_BOX` | `<module>` | test_listen_errors.py:102,210,228 |
| 31 | binding | `SKIPPED` | `<module>` | test_listen_errors.py:122,134,153,172,209 (+3); pfblockerng.inc:10065,10095,11624,15527 |
| 32 | binding | `NONE_BOUND` | `<module>` | test_listen_errors.py:211,229 |
| 33 | binding | `DOT_OFF` | `<module>` | test_listen_errors.py:197 |
| 34 | binding | `DNSBL_VIP4` | `<module>` | test_listen_errors.py:120,171,194 |
| 38 | function | `busy_port` | `<module>` | test_listen_errors.py:110,115,119,122,127 (+11) |
| 45 | function | `no_boot` | `<module>` | test_listen_errors.py:202 |
| 45 | parameter | `monkeypatch` | `no_boot` | Bound in this function; direct calls indexed on its declaration |
| 51 | function | `quiet_boot` | `<module>` | test_listen_errors.py:112,127,141,160,183; test_upstream_observer.py:377,416,426 |
| 51 | parameter | `module_dir` | `quiet_boot` | Bound in this function; direct calls indexed on its declaration |
| 51 | parameter | `monkeypatch` | `quiet_boot` | Bound in this function; direct calls indexed on its declaration |
| 55 | function | `boot_without_log_files` | `quiet_boot` | test_dot.py:230,235; test_frontend_e2e.py:479,485; test_listen_errors.py:62; test_no_module.py:237,245; test_privilege_drop.py:74,84; test_upstream_observer.py:381,388 |
| 55 | parameter | `directory` | `quiet_boot.boot_without_log_files` | Bound in this function; direct calls indexed on its declaration |
| 65 | function | `_serve` | `<module>` | frontend_helpers.py:143,146; test_listen_errors.py:117,131,149,168,192 |
| 65 | parameter | `argv` | `_serve` | Bound in this function; direct calls indexed on its declaration |
| 69 | function | `scenario` | `_serve` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 73 | Try | `Try` | `_serve.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 75 | If | `task.done()` | `_serve.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 77 | If | `not ready.done()` | `_serve.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 89 | function | `_skip_lines` | `<module>` | test_listen_errors.py:122,134,153,172 |
| 89 | parameter | `stderr` | `_skip_lines` | Bound in this function; direct calls indexed on its declaration |
| 93 | function | `_dot_config` | `<module>` | test_listen_errors.py:146,165 |
| 93 | parameter | `directory` | `_dot_config` | Bound in this function; direct calls indexed on its declaration |
| 93 | parameter | `certificate` | `_dot_config` | Bound in this function; direct calls indexed on its declaration |
| 93 | parameter | `tls_port` | `_dot_config` | Bound in this function; direct calls indexed on its declaration |
| 100 | binding | `UNBINDABLE` | `<module>` | test_listen_errors.py:106 |
| 107 | function | `test_an_address_that_cannot_bind_is_skipped_with_one_line_and_the_others_are_served` | `<module>` | pytest collection |
| 108 | parameter | `host` | `test_an_address_that_cannot_bind_is_skipped_with_one_line_and_the_others_are_served` | Bound in this function; direct calls indexed on its declaration |
| 109 | parameter | `reason` | `test_an_address_that_cannot_bind_is_skipped_with_one_line_and_the_others_are_served` | Bound in this function; direct calls indexed on its declaration |
| 110 | parameter | `busy_port` | `test_an_address_that_cannot_bind_is_skipped_with_one_line_and_the_others_are_served` | Bound in this function; direct calls indexed on its declaration |
| 111 | parameter | `module_dir` | `test_an_address_that_cannot_bind_is_skipped_with_one_line_and_the_others_are_served` | Bound in this function; direct calls indexed on its declaration |
| 112 | parameter | `quiet_boot` | `test_an_address_that_cannot_bind_is_skipped_with_one_line_and_the_others_are_served` | Bound in this function; direct calls indexed on its declaration |
| 113 | parameter | `capfd` | `test_an_address_that_cannot_bind_is_skipped_with_one_line_and_the_others_are_served` | Bound in this function; direct calls indexed on its declaration |
| 126 | function | `test_an_address_that_cannot_bind_is_skipped_wherever_it_is_in_the_list` | `<module>` | pytest collection |
| 127 | parameter | `busy_port` | `test_an_address_that_cannot_bind_is_skipped_wherever_it_is_in_the_list` | Bound in this function; direct calls indexed on its declaration |
| 127 | parameter | `module_dir` | `test_an_address_that_cannot_bind_is_skipped_wherever_it_is_in_the_list` | Bound in this function; direct calls indexed on its declaration |
| 127 | parameter | `quiet_boot` | `test_an_address_that_cannot_bind_is_skipped_wherever_it_is_in_the_list` | Bound in this function; direct calls indexed on its declaration |
| 127 | parameter | `capfd` | `test_an_address_that_cannot_bind_is_skipped_wherever_it_is_in_the_list` | Bound in this function; direct calls indexed on its declaration |
| 137 | function | `test_a_dot_address_that_cannot_bind_is_skipped_and_the_other_dot_addresses_are_served` | `<module>` | pytest collection |
| 138 | parameter | `tmp_path` | `test_a_dot_address_that_cannot_bind_is_skipped_and_the_other_dot_addresses_are_served` | Bound in this function; direct calls indexed on its declaration |
| 139 | parameter | `module_dir` | `test_a_dot_address_that_cannot_bind_is_skipped_and_the_other_dot_addresses_are_served` | Bound in this function; direct calls indexed on its declaration |
| 140 | parameter | `certificate` | `test_a_dot_address_that_cannot_bind_is_skipped_and_the_other_dot_addresses_are_served` | Bound in this function; direct calls indexed on its declaration |
| 141 | parameter | `quiet_boot` | `test_a_dot_address_that_cannot_bind_is_skipped_and_the_other_dot_addresses_are_served` | Bound in this function; direct calls indexed on its declaration |
| 142 | parameter | `capfd` | `test_a_dot_address_that_cannot_bind_is_skipped_and_the_other_dot_addresses_are_served` | Bound in this function; direct calls indexed on its declaration |
| 156 | function | `test_dot_that_binds_nowhere_does_not_stop_the_plain_listeners` | `<module>` | pytest collection |
| 157 | parameter | `tmp_path` | `test_dot_that_binds_nowhere_does_not_stop_the_plain_listeners` | Bound in this function; direct calls indexed on its declaration |
| 158 | parameter | `module_dir` | `test_dot_that_binds_nowhere_does_not_stop_the_plain_listeners` | Bound in this function; direct calls indexed on its declaration |
| 159 | parameter | `certificate` | `test_dot_that_binds_nowhere_does_not_stop_the_plain_listeners` | Bound in this function; direct calls indexed on its declaration |
| 160 | parameter | `quiet_boot` | `test_dot_that_binds_nowhere_does_not_stop_the_plain_listeners` | Bound in this function; direct calls indexed on its declaration |
| 161 | parameter | `capfd` | `test_dot_that_binds_nowhere_does_not_stop_the_plain_listeners` | Bound in this function; direct calls indexed on its declaration |
| 180 | function | `test_a_dot_setup_that_cannot_be_served_is_one_error_line_and_plain_dns_keeps_serving` | `<module>` | pytest collection |
| 181 | parameter | `tmp_path` | `test_a_dot_setup_that_cannot_be_served_is_one_error_line_and_plain_dns_keeps_serving` | Bound in this function; direct calls indexed on its declaration |
| 182 | parameter | `module_dir` | `test_a_dot_setup_that_cannot_be_served_is_one_error_line_and_plain_dns_keeps_serving` | Bound in this function; direct calls indexed on its declaration |
| 183 | parameter | `quiet_boot` | `test_a_dot_setup_that_cannot_be_served_is_one_error_line_and_plain_dns_keeps_serving` | Bound in this function; direct calls indexed on its declaration |
| 184 | parameter | `capfd` | `test_a_dot_setup_that_cannot_be_served_is_one_error_line_and_plain_dns_keeps_serving` | Bound in this function; direct calls indexed on its declaration |
| 185 | parameter | `config_kwargs` | `test_a_dot_setup_that_cannot_be_served_is_one_error_line_and_plain_dns_keeps_serving` | Bound in this function; direct calls indexed on its declaration |
| 186 | parameter | `reason` | `test_a_dot_setup_that_cannot_be_served_is_one_error_line_and_plain_dns_keeps_serving` | Bound in this function; direct calls indexed on its declaration |
| 201 | function | `test_when_no_address_binds_each_is_logged_once_and_it_exits_1_without_booting` | `<module>` | pytest collection |
| 202 | parameter | `busy_port` | `test_when_no_address_binds_each_is_logged_once_and_it_exits_1_without_booting` | Bound in this function; direct calls indexed on its declaration |
| 202 | parameter | `no_boot` | `test_when_no_address_binds_each_is_logged_once_and_it_exits_1_without_booting` | Bound in this function; direct calls indexed on its declaration |
| 202 | parameter | `capfd` | `test_when_no_address_binds_each_is_logged_once_and_it_exits_1_without_booting` | Bound in this function; direct calls indexed on its declaration |
| 215 | function | `test_the_real_process_exits_1_with_one_line_per_address_when_none_can_be_bound` | `<module>` | pytest collection |
| 216 | parameter | `busy_port` | `test_the_real_process_exits_1_with_one_line_per_address_when_none_can_be_bound` | Bound in this function; direct calls indexed on its declaration |
| 216 | parameter | `tmp_path` | `test_the_real_process_exits_1_with_one_line_per_address_when_none_can_be_bound` | Bound in this function; direct calls indexed on its declaration |

### tests/dns_proxy/test_no_module.py

| Line | Unit | Name or guard | Owner | Search consumers |
|---|---|---|---|---|
| 37 | binding | `CLIENT` | `<module>` | test_frontend_e2e.py:34,49,107,124,172 (+2); test_no_module.py:55; test_safesearch.py:32,100; test_upstream_observer.py:37,75,114,174,198 (+1); pfblockerng.inc:6816 |
| 38 | binding | `VIP4` | `<module>` | test_dot.py:42,258; test_frontend_e2e.py:35,75,182,423,502; test_integration_unbound.py:53,265,309,375,473; test_no_module.py:279; test_safesearch.py:35,193 |
| 39 | binding | `BLOCKED_ADDRESS` | `<module>` | test_no_module.py:142,280,306 |
| 40 | binding | `ZONE` | `<module>` | test_connection_limits.py:29,195,228,322; test_dot.py:43,238,260; test_frontend_e2e.py:36,66,80,87,97 (+21); test_hostile.py:37,80,153,281; test_no_module.py:77,106,114,115,127 (+6); test_safesearch.py:39,122,137,147,158 (+10); pfb_unbound.py:4048,4050,4930,5021,5113 (+3); pfblockerng.inc:11832 |
| 46 | binding | `MODULE_ANSWERED` | `<module>` | test_no_module.py:73 |
| 53 | function | `_resolve` | `<module>` | test_frontend_e2e.py:49,68,80,88,97 (+22); test_no_module.py:78,88,100,108,116; test_safesearch.py:100,123,137,149,159 (+8) |
| 53 | parameter | `module` | `_resolve` | Bound in this function; direct calls indexed on its declaration |
| 53 | parameter | `wire` | `_resolve` | Bound in this function; direct calls indexed on its declaration |
| 53 | parameter | `forward` | `_resolve` | Bound in this function; direct calls indexed on its declaration |
| 58 | function | `_framed` | `<module>` | test_connection_limits.py:83,89,164; test_no_module.py:183 |
| 58 | parameter | `wire` | `_framed` | Bound in this function; direct calls indexed on its declaration |
| 62 | type | `_Collector` | `<module>` | test_hostile.py:138,158; test_no_module.py:207 |
| 63 | function | `__init__` | `_Collector` | pfb_dns_proxy.py:298,558,592,600,635; unbound_shim.py:155,169,233,260,309 (+1); frontend_constants.py:60,61; frontend_helpers.py:107,135,182,221,236; test_connection_limits.py:36,37,290; test_hostile.py:139,336; test_integration_unbound.py:104,156; pfb_unbound.py:995,1589,3421,3422,6490; unboundmodule.py:425 |
| 64 | field write | `self.replies` | `_Collector.__init__` | pfb_dns_proxy.py:242; frontend_helpers.py:276; test_frontend_e2e.py:440,445,447,451,452; test_hostile.py:140,143,165,168,173 (+6); test_integration_unbound.py:163,471,472; test_no_module.py:67,215; pfb_unbound.py:7077 |
| 66 | function | `datagram_received` | `_Collector` | pfb_dns_proxy.py:565,595,604; frontend_helpers.py:228,239; test_hostile.py:142,343 |
| 66 | parameter | `data` | `_Collector.datagram_received` | Bound in this function; direct calls indexed on its declaration |
| 66 | parameter | `addr` | `_Collector.datagram_received` | Bound in this function; direct calls indexed on its declaration |
| 74 | function | `test_a_query_the_module_would_answer_itself_goes_to_unbound_untouched_without_a_module` | `<module>` | pytest collection |
| 75 | parameter | `booted` | `test_a_query_the_module_would_answer_itself_goes_to_unbound_untouched_without_a_module` | Bound in this function; direct calls indexed on its declaration |
| 75 | parameter | `wire` | `test_a_query_the_module_would_answer_itself_goes_to_unbound_untouched_without_a_module` | Bound in this function; direct calls indexed on its declaration |
| 84 | function | `forward` | `test_a_query_the_module_would_answer_itself_goes_to_unbound_untouched_without_a_module` | pfb_dns_proxy.py:18,327,328,330,338 (+8); test_frontend_e2e.py:49,51,163,166,195 (+3); test_hostile.py:76,80; test_integration_unbound.py:95,97; test_no_module.py:53,55,88; test_safesearch.py:100,102; test_unbound_clause_shape.py:41,43; pfblockerng.inc:6666,8268,8940,8970,12325 (+1); pfblockerng.sh:886; DnsProxyResolverMoveTest.php:146,147,153,764,770 |
| 84 | parameter | `sent` | `test_a_query_the_module_would_answer_itself_goes_to_unbound_untouched_without_a_module.forward` | Bound in this function; direct calls indexed on its declaration |
| 93 | function | `test_unbound_not_answering_is_a_servfail_for_the_query_with_one_warning_naming_it` | `<module>` | pytest collection |
| 94 | parameter | `capfd` | `test_unbound_not_answering_is_a_servfail_for_the_query_with_one_warning_naming_it` | Bound in this function; direct calls indexed on its declaration |
| 96 | function | `silent` | `test_unbound_not_answering_is_a_servfail_for_the_query_with_one_warning_naming_it` | frontend_constants.py:43; frontend_helpers.py:182,184,231; test_frontend_e2e.py:228,232,326,329,458; test_hostile.py:153; test_no_module.py:100,204,220; test_safesearch.py:52,75,199,207; pfb_unbound.py:718,2949,6013,7321,7619; pfblockerng.inc:1348,1636,4500,5502,5583 (+3); pfblockerng.sh:1045,1799,1800; unboundmodule.py:281,300; pyproject.toml:191,195 |
| 96 | parameter | `_wire` | `test_unbound_not_answering_is_a_servfail_for_the_query_with_one_warning_naming_it.silent` | Bound in this function; direct calls indexed on its declaration |
| 105 | function | `test_a_query_without_a_question_gets_formerr_and_never_reaches_unbound` | `<module>` | pytest collection |
| 113 | function | `test_a_response_packet_is_dropped_and_never_reaches_unbound` | `<module>` | pytest collection |
| 123 | function | `test_udp_and_tcp_forward_a_listed_name_with_the_real_client_in_the_proxyv2_header` | `<module>` | pytest collection |
| 126 | function | `scenario` | `test_udp_and_tcp_forward_a_listed_name_with_the_real_client_in_the_proxyv2_header` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:139,159,169,176,197 (+4); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 130 | Try | `Try` | `test_udp_and_tcp_forward_a_listed_name_with_the_real_client_in_the_proxyv2_header.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 150 | function | `test_dot_forwards_a_listed_name_with_the_tls_client_in_the_proxyv2_header` | `<module>` | pytest collection |
| 151 | parameter | `tmp_path` | `test_dot_forwards_a_listed_name_with_the_tls_client_in_the_proxyv2_header` | Bound in this function; direct calls indexed on its declaration |
| 151 | parameter | `certificate` | `test_dot_forwards_a_listed_name_with_the_tls_client_in_the_proxyv2_header` | Bound in this function; direct calls indexed on its declaration |
| 159 | function | `scenario` | `test_dot_forwards_a_listed_name_with_the_tls_client_in_the_proxyv2_header` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,169,176,197 (+4); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 163 | Try | `Try` | `test_dot_forwards_a_listed_name_with_the_tls_client_in_the_proxyv2_header.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 175 | function | `test_tcp_clients_over_the_cap_are_closed_unread_without_a_module` | `<module>` | pytest collection |
| 176 | function | `scenario` | `test_tcp_clients_over_the_cap_are_closed_unread_without_a_module` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,197 (+4); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 182 | Try | `Try` | `test_tcp_clients_over_the_cap_are_closed_unread_without_a_module.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 186 | Try | `Try` | `test_tcp_clients_over_the_cap_are_closed_unread_without_a_module.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 188 | ExceptHandler | `ConnectionError` | `test_tcp_clients_over_the_cap_are_closed_unread_without_a_module.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 193 | If | `extra is not None` | `test_tcp_clients_over_the_cap_are_closed_unread_without_a_module.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 200 | function | `test_udp_queries_over_the_in_flight_cap_are_dropped_without_a_module` | `<module>` | pytest collection |
| 200 | parameter | `monkeypatch` | `test_udp_queries_over_the_in_flight_cap_are_dropped_without_a_module` | Bound in this function; direct calls indexed on its declaration |
| 201 | function | `scenario` | `test_udp_queries_over_the_in_flight_cap_are_dropped_without_a_module` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+4); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 211 | Try | `Try` | `test_udp_queries_over_the_in_flight_cap_are_dropped_without_a_module.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 226 | function | `test_no_module_is_off_unless_asked_for` | `<module>` | pytest collection |
| 232 | function | `boots` | `<module>` | pfb_dns_proxy.py:19,22,208,719; test_listen_errors.py:46; test_no_module.py:1,233,290,293; test_privilege_drop.py:2,162; pfblockerng.inc:13536; pyproject.toml:125 |
| 232 | parameter | `module_dir` | `boots` | Bound in this function; direct calls indexed on its declaration |
| 232 | parameter | `monkeypatch` | `boots` | Bound in this function; direct calls indexed on its declaration |
| 237 | function | `boot_without_log_files` | `boots` | test_dot.py:230,235; test_frontend_e2e.py:479,485; test_listen_errors.py:55,62; test_no_module.py:245; test_privilege_drop.py:74,84; test_upstream_observer.py:381,388 |
| 237 | parameter | `directory` | `boots.boot_without_log_files` | Bound in this function; direct calls indexed on its declaration |
| 249 | function | `_serve_and_ask` | `<module>` | test_no_module.py:292,305 |
| 249 | parameter | `argv` | `_serve_and_ask` | Bound in this function; direct calls indexed on its declaration |
| 249 | parameter | `wire` | `_serve_and_ask` | Bound in this function; direct calls indexed on its declaration |
| 253 | function | `scenario` | `_serve_and_ask` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+4); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 260 | Try | `Try` | `_serve_and_ask.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 262 | If | `task.done()` | `_serve_and_ask.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 264 | If | `not ready.done()` | `_serve_and_ask.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 283 | function | `test_the_module_boots_and_the_observer_socket_exists_only_with_a_module` | `<module>` | pytest collection |
| 284 | parameter | `extra` | `test_the_module_boots_and_the_observer_socket_exists_only_with_a_module` | Bound in this function; direct calls indexed on its declaration |
| 285 | parameter | `booted_from_module_dir` | `test_the_module_boots_and_the_observer_socket_exists_only_with_a_module` | Bound in this function; direct calls indexed on its declaration |
| 286 | parameter | `observer` | `test_the_module_boots_and_the_observer_socket_exists_only_with_a_module` | Bound in this function; direct calls indexed on its declaration |
| 287 | parameter | `forwarded` | `test_the_module_boots_and_the_observer_socket_exists_only_with_a_module` | Bound in this function; direct calls indexed on its declaration |
| 288 | parameter | `answer` | `test_the_module_boots_and_the_observer_socket_exists_only_with_a_module` | Bound in this function; direct calls indexed on its declaration |
| 289 | parameter | `module_dir` | `test_the_module_boots_and_the_observer_socket_exists_only_with_a_module` | Bound in this function; direct calls indexed on its declaration |
| 290 | parameter | `boots` | `test_the_module_boots_and_the_observer_socket_exists_only_with_a_module` | Bound in this function; direct calls indexed on its declaration |
| 293 | IfExp | `booted_from_module_dir` | `test_the_module_boots_and_the_observer_socket_exists_only_with_a_module` | test_no_module.py:283 |
| 298 | function | `test_serve_starts_and_forwards_with_no_pfb_unbound_py_in_the_module_dir` | `<module>` | pytest collection |
| 299 | parameter | `where` | `test_serve_starts_and_forwards_with_no_pfb_unbound_py_in_the_module_dir` | Bound in this function; direct calls indexed on its declaration |
| 299 | parameter | `tmp_path` | `test_serve_starts_and_forwards_with_no_pfb_unbound_py_in_the_module_dir` | Bound in this function; direct calls indexed on its declaration |
| 299 | parameter | `monkeypatch` | `test_serve_starts_and_forwards_with_no_pfb_unbound_py_in_the_module_dir` | Bound in this function; direct calls indexed on its declaration |
| 303 | If | `where == 'empty'` | `test_serve_starts_and_forwards_with_no_pfb_unbound_py_in_the_module_dir` | test_no_module.py:298 |
| 310 | function | `test_the_real_process_starts_with_no_module_dir_forwards_and_stops_cleanly_on_sigterm` | `<module>` | pytest collection |
| 310 | parameter | `tmp_path` | `test_the_real_process_starts_with_no_module_dir_forwards_and_stops_cleanly_on_sigterm` | Bound in this function; direct calls indexed on its declaration |

### tests/dns_proxy/test_privilege_drop.py

| Line | Unit | Name or guard | Owner | Search consumers |
|---|---|---|---|---|
| 33 | binding | `NO_SUCH_USER` | `<module>` | test_privilege_drop.py:120,130 |
| 34 | binding | `NEEDS_ROOT` | `<module>` | test_privilege_drop.py:206,254 |
| 39 | function | `test_user_defaults_to_no_drop` | `<module>` | pytest collection |
| 48 | function | `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one` | `<module>` | pytest collection |
| 49 | parameter | `no_module` | `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one` | Bound in this function; direct calls indexed on its declaration |
| 50 | parameter | `module_dir` | `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one` | Bound in this function; direct calls indexed on its declaration |
| 51 | parameter | `tmp_path` | `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one` | Bound in this function; direct calls indexed on its declaration |
| 52 | parameter | `certificate` | `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one` | Bound in this function; direct calls indexed on its declaration |
| 53 | parameter | `monkeypatch` | `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one` | Bound in this function; direct calls indexed on its declaration |
| 62 | function | `spy` | `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one` | test_dot.py:159,165,202,206; test_frontend_e2e.py:115,119; test_hostile.py:310,314; test_privilege_drop.py:82,83 |
| 62 | parameter | `name` | `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.spy` | Bound in this function; direct calls indexed on its declaration |
| 62 | parameter | `real` | `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.spy` | Bound in this function; direct calls indexed on its declaration |
| 63 | function | `wrapper` | `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.spy` | unbound_shim.py:146; test_privilege_drop.py:67; pfb_unbound.py:4757,4794; pfblockerng.inc:1263,1632,2587,4226,4230 (+18); unboundmodule.py:154,163,172,284,461 |
| 63 | parameter | `args` | `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.spy.wrapper` | Bound in this function; direct calls indexed on its declaration |
| 63 | parameter | `kwargs` | `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.spy.wrapper` | Bound in this function; direct calls indexed on its declaration |
| 64 | IfExp | `name == 'bind'` | `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.spy.wrapper` | unbound_shim.py:146; test_privilege_drop.py:63,67; pfb_unbound.py:4757,4794; pfblockerng.inc:1263,1632,2587,4226,4230 (+18); unboundmodule.py:154,163,172,284,461 |
| 69 | function | `record` | `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one` | dnswire.py:1,265,270,284; test_connection_limits.py:407; test_frontend_e2e.py:317,321; test_privilege_drop.py:85,86,87; test_safesearch.py:164; test_unbound_shim.py:112; pfb_unbound.py:1049,1051,1057,1068,1071 (+33); pfblockerng.inc:79,97,100,102,103 (+45); pfblockerng.sh:804,1603,2206,2228,2329 (+2); unboundmodule.py:85 |
| 69 | parameter | `name` | `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.record` | Bound in this function; direct calls indexed on its declaration |
| 74 | function | `boot_without_log_files` | `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one` | test_dot.py:230,235; test_frontend_e2e.py:479,485; test_listen_errors.py:55,62; test_no_module.py:237,245; test_privilege_drop.py:84; test_upstream_observer.py:381,388 |
| 74 | parameter | `directory` | `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.boot_without_log_files` | Bound in this function; direct calls indexed on its declaration |
| 89 | function | `scenario` | `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 94 | IfExp | `no_module` | `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 99 | Try | `Try` | `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 113 | IfExp | `no_module` | `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one` | test_privilege_drop.py:48 |
| 121 | function | `test_an_unknown_or_empty_user_exits_1_before_anything_is_bound` | `<module>` | pytest collection |
| 122 | parameter | `name` | `test_an_unknown_or_empty_user_exits_1_before_anything_is_bound` | Bound in this function; direct calls indexed on its declaration |
| 122 | parameter | `monkeypatch` | `test_an_unknown_or_empty_user_exits_1_before_anything_is_bound` | Bound in this function; direct calls indexed on its declaration |
| 122 | parameter | `capsys` | `test_an_unknown_or_empty_user_exits_1_before_anything_is_bound` | Bound in this function; direct calls indexed on its declaration |
| 131 | function | `test_an_unknown_or_empty_user_makes_the_real_process_exit_1` | `<module>` | pytest collection |
| 131 | parameter | `tmp_path` | `test_an_unknown_or_empty_user_makes_the_real_process_exit_1` | Bound in this function; direct calls indexed on its declaration |
| 131 | parameter | `name` | `test_an_unknown_or_empty_user_makes_the_real_process_exit_1` | Bound in this function; direct calls indexed on its declaration |
| 144 | function | `test_a_drop_the_os_refuses_exits_1_with_a_message_before_the_module_boots` | `<module>` | pytest collection |
| 145 | parameter | `failing` | `test_a_drop_the_os_refuses_exits_1_with_a_message_before_the_module_boots` | Bound in this function; direct calls indexed on its declaration |
| 145 | parameter | `monkeypatch` | `test_a_drop_the_os_refuses_exits_1_with_a_message_before_the_module_boots` | Bound in this function; direct calls indexed on its declaration |
| 145 | parameter | `capsys` | `test_a_drop_the_os_refuses_exits_1_with_a_message_before_the_module_boots` | Bound in this function; direct calls indexed on its declaration |
| 147 | function | `refuse` | `test_a_drop_the_os_refuses_exits_1_with_a_message_before_the_module_boots` | test_dot.py:199,204; test_integration_unbound.py:92,94; test_privilege_drop.py:151; test_upstream_observer.py:229,288; pfblockerng.inc:446,4880,5022,5024,16710 (+2); pfblockerng.sh:2387 |
| 147 | parameter | `_args` | `test_a_drop_the_os_refuses_exits_1_with_a_message_before_the_module_boots.refuse` | Bound in this function; direct calls indexed on its declaration |
| 150 | For | `('setgroups', 'setgid', 'setuid')` | `test_a_drop_the_os_refuses_exits_1_with_a_message_before_the_module_boots` | test_privilege_drop.py:144 |
| 151 | IfExp | `name == failing` | `test_a_drop_the_os_refuses_exits_1_with_a_message_before_the_module_boots` | test_privilege_drop.py:144 |
| 161 | function | `_interpreter_for` | `<module>` | test_privilege_drop.py:210,262 |
| 161 | parameter | `user` | `_interpreter_for` | Bound in this function; direct calls indexed on its declaration |
| 164 | For | `filter(None, candidates)` | `_interpreter_for` | test_privilege_drop.py:161,210,262 |
| 165 | Try | `Try` | `_interpreter_for` | test_privilege_drop.py:161,210,262 |
| 173 | ExceptHandler | `OSError` | `_interpreter_for` | test_privilege_drop.py:161,210,262 |
| 175 | If | `probe.returncode == 0` | `_interpreter_for` | test_privilege_drop.py:161,210,262 |
| 180 | function | `_module_dir_for_any_user` | `<module>` | test_privilege_drop.py:211 |
| 184 | For | `('pfb_unbound.py', 'pfb_dnsbl_regex_rules.py')` | `_module_dir_for_any_user` | test_privilege_drop.py:180,211 |
| 196 | function | `_status_ids` | `<module>` | test_privilege_drop.py:232,264 |
| 196 | parameter | `pid` | `_status_ids` | Bound in this function; direct calls indexed on its declaration |
| 199 | For | `Path(f'/proc/{pid}/status').read_text(encoding='utf-8').splitlines()` | `_status_ids` | test_privilege_drop.py:196,232,264 |
| 201 | If | `key in ('Uid', 'Gid', 'Groups')` | `_status_ids` | test_privilege_drop.py:196,232,264 |
| 208 | function | `test_the_real_process_serves_as_the_named_user_and_its_files_belong_to_that_user` | `<module>` | pytest collection |
| 208 | parameter | `user` | `test_the_real_process_serves_as_the_named_user_and_its_files_belong_to_that_user` | Bound in this function; direct calls indexed on its declaration |
| 217 | Try | `Try` | `test_the_real_process_serves_as_the_named_user_and_its_files_belong_to_that_user` | test_privilege_drop.py:208 |
| 221 | For | `child.stderr` | `test_the_real_process_serves_as_the_named_user_and_its_files_belong_to_that_user` | test_privilege_drop.py:208 |
| 223 | If | `(match := re.search('listening on 127\\.0\\.0\\.1:(\\d+)', line))` | `test_the_real_process_serves_as_the_named_user_and_its_files_belong_to_that_user` | test_privilege_drop.py:208 |
| 239 | If | `child.poll() is None` | `test_the_real_process_serves_as_the_named_user_and_its_files_belong_to_that_user` | test_privilege_drop.py:208 |
| 242 | If | `child.stderr is not None` | `test_the_real_process_serves_as_the_named_user_and_its_files_belong_to_that_user` | test_privilege_drop.py:208 |
| 256 | function | `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir` | `<module>` | pytest collection |
| 257 | parameter | `user` | `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir` | Bound in this function; direct calls indexed on its declaration |
| 257 | parameter | `tmp_path` | `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir` | Bound in this function; direct calls indexed on its declaration |

### tests/dns_proxy/test_proxyv2.py

| Line | Unit | Name or guard | Owner | Search consumers |
|---|---|---|---|---|
| 8 | binding | `SIGNATURE` | `<module>` | proxyv2.py:8,19; test_proxyv2.py:11,12,13,14,18 |
| 11 | binding | `IPV4_UDP` | `<module>` | test_proxyv2.py:22,38 |
| 12 | binding | `IPV4_TCP` | `<module>` | test_proxyv2.py:26 |
| 13 | binding | `IPV6_UDP` | `<module>` | test_proxyv2.py:30 |
| 14 | binding | `IPV6_TCP` | `<module>` | test_proxyv2.py:34,38 |
| 17 | function | `test_signature_constant` | `<module>` | pytest collection |
| 21 | function | `test_ipv4_udp` | `<module>` | pytest collection |
| 25 | function | `test_ipv4_tcp` | `<module>` | pytest collection |
| 29 | function | `test_ipv6_udp` | `<module>` | pytest collection |
| 33 | function | `test_ipv6_tcp` | `<module>` | pytest collection |
| 37 | function | `test_length_field_counts_everything_after_the_fixed_16_bytes` | `<module>` | pytest collection |
| 38 | For | `(IPV4_UDP, IPV6_TCP)` | `test_length_field_counts_everything_after_the_fixed_16_bytes` | test_proxyv2.py:37 |
| 43 | function | `test_mixed_address_families_are_rejected` | `<module>` | pytest collection |
| 48 | function | `test_non_address_host_is_rejected` | `<module>` | pytest collection |

### tests/dns_proxy/test_safesearch.py

| Line | Unit | Name or guard | Owner | Search consumers |
|---|---|---|---|---|
| 32 | binding | `CLIENT` | `<module>` | test_frontend_e2e.py:34,49,107,124,172 (+2); test_no_module.py:37,55; test_safesearch.py:100; test_upstream_observer.py:37,75,114,174,198 (+1); pfblockerng.inc:6816 |
| 33 | binding | `DUCK` | `<module>` | test_safesearch.py:36,40,41,56,123 (+14) |
| 34 | binding | `TARGET` | `<module>` | test_safesearch.py:36,43,44,130,131 (+7) |
| 35 | binding | `VIP4` | `<module>` | test_dot.py:42,258; test_frontend_e2e.py:35,75,182,423,502; test_integration_unbound.py:53,265,309,375,473; test_no_module.py:38,279; test_safesearch.py:193 |
| 36 | binding | `CNAME_TO_TARGET` | `<module>` | test_safesearch.py:130,283 |
| 37 | binding | `TARGET_A` | `<module>` | test_safesearch.py:117,140,283 |
| 38 | binding | `TARGET_AAAA` | `<module>` | test_safesearch.py:117 |
| 39 | binding | `ZONE` | `<module>` | test_connection_limits.py:29,195,228,322; test_dot.py:43,238,260; test_frontend_e2e.py:36,66,80,87,97 (+21); test_hostile.py:37,80,153,281; test_no_module.py:40,77,106,114,115 (+7); test_safesearch.py:122,137,147,158,176 (+9); pfb_unbound.py:4048,4050,4930,5021,5113 (+3); pfblockerng.inc:11832 |
| 64 | type | `TargetTroubles` | `<module>` | test_safesearch.py:201 |
| 67 | function | `answer` | `TargetTroubles` | dnswire.py:337; pfb_dns_proxy.py:88,260,374,388,390 (+4); pfb_upstream_observer.py:11,20,94; pfsense_dot.py:91; unbound_shim.py:237,242,243,269,279; frontend_constants.py:36; frontend_helpers.py:77,112,125,155,211 (+1); test_connection_limits.py:135,328,329,407; test_dnswire.py:116; test_dot.py:260,329; test_frontend_e2e.py:144,181,189,221,222 (+1); test_hostile.py:124,270; test_integration_unbound.py:326,385,539,552; test_no_module.py:115,140,170,277,288 (+1); test_safesearch.py:68,78,186,238; test_unbound_shim.py:226,252,260,309,311; test_upstream_observer.py:434; pfb_unbound.py:1255,1256,1257,1261,1286 (+26); pfblockerng.inc:3969,4253,6115,6145,6407 (+3); unboundmodule.py:103,139,284,297,313 (+7); test_smoke_dns_proxy.py:33,35,398,443,444 (+20) |
| 67 | parameter | `wire` | `TargetTroubles.answer` | Bound in this function; direct calls indexed on its declaration |
| 70 | If | `query.questions[0].name == 'servfail-target.example.'` | `TargetTroubles.answer` | dnswire.py:337; pfb_dns_proxy.py:88,260,374,388,390 (+4); pfb_upstream_observer.py:11,20,94; pfsense_dot.py:91; unbound_shim.py:237,242,243,269,279; frontend_constants.py:36; frontend_helpers.py:77,112,125,155,211 (+1); test_connection_limits.py:135,328,329,407; test_dnswire.py:116; test_dot.py:260,329; test_frontend_e2e.py:144,181,189,221,222 (+1); test_hostile.py:124,270; test_integration_unbound.py:326,385,539,552; test_no_module.py:115,140,170,277,288 (+1); test_safesearch.py:67,68,78,186,238; test_unbound_shim.py:226,252,260,309,311; test_upstream_observer.py:434; pfb_unbound.py:1255,1256,1257,1261,1286 (+26); pfblockerng.inc:3969,4253,6115,6145,6407 (+3); unboundmodule.py:103,139,284,297,313 (+7); test_smoke_dns_proxy.py:33,35,398,443,444 (+20) |
| 74 | function | `__call__` | `TargetTroubles` | pfb_dns_proxy.py:642; frontend_helpers.py:124 |
| 74 | parameter | `wire` | `TargetTroubles.__call__` | Bound in this function; direct calls indexed on its declaration |
| 75 | If | `dnswire.parse(wire).questions[0].name == 'silent-target.example.'` | `TargetTroubles.__call__` | pfb_dns_proxy.py:642; frontend_helpers.py:124; test_safesearch.py:74 |
| 82 | function | `cache_calls` | `<module>` | test_safesearch.py:120,133 |
| 82 | parameter | `ss_booted` | `cache_calls` | Bound in this function; direct calls indexed on its declaration |
| 88 | function | `store` | `cache_calls` | test_safesearch.py:83,89,95,133; pfb_unbound.py:2186,5533,6245,6482,7321 (+3); pfblockerng.inc:10088,10093,10100,10101,10102 (+14); unboundmodule.py:295,296,297,305 |
| 88 | parameter | `qstate` | `cache_calls.store` | Bound in this function; direct calls indexed on its declaration |
| 88 | parameter | `qinfo` | `cache_calls.store` | Bound in this function; direct calls indexed on its declaration |
| 88 | parameter | `msgrep` | `cache_calls.store` | Bound in this function; direct calls indexed on its declaration |
| 88 | parameter | `is_referral` | `cache_calls.store` | Bound in this function; direct calls indexed on its declaration |
| 92 | function | `invalidate` | `cache_calls` | test_safesearch.py:93,96,133; unboundmodule.py:325 |
| 92 | parameter | `qstate` | `cache_calls.invalidate` | Bound in this function; direct calls indexed on its declaration |
| 92 | parameter | `qinfo` | `cache_calls.invalidate` | Bound in this function; direct calls indexed on its declaration |
| 100 | function | `_resolve` | `<module>` | test_frontend_e2e.py:49,68,80,88,97 (+22); test_no_module.py:53,78,88,100,108 (+1); test_safesearch.py:123,137,149,159,177 (+7) |
| 100 | parameter | `booted` | `_resolve` | Bound in this function; direct calls indexed on its declaration |
| 100 | parameter | `wire` | `_resolve` | Bound in this function; direct calls indexed on its declaration |
| 100 | parameter | `forward` | `_resolve` | Bound in this function; direct calls indexed on its declaration |
| 100 | parameter | `client` | `_resolve` | Bound in this function; direct calls indexed on its declaration |
| 105 | function | `_answers` | `<module>` | test_frontend_e2e.py:54,75,131,145,182 (+2); test_integration_unbound.py:246,265,266,286,309 (+9); test_safesearch.py:130,138,193,209,215 (+2) |
| 105 | parameter | `reply` | `_answers` | Bound in this function; direct calls indexed on its declaration |
| 109 | function | `_asked` | `<module>` | test_safesearch.py:131,187,210,246,260 (+1) |
| 109 | parameter | `unbound` | `_asked` | Bound in this function; direct calls indexed on its declaration |
| 119 | function | `test_cname_is_chased_and_the_client_gets_the_cname_plus_the_targets_address` | `<module>` | pytest collection |
| 120 | parameter | `ss_booted` | `test_cname_is_chased_and_the_client_gets_the_cname_plus_the_targets_address` | Bound in this function; direct calls indexed on its declaration |
| 120 | parameter | `cache_calls` | `test_cname_is_chased_and_the_client_gets_the_cname_plus_the_targets_address` | Bound in this function; direct calls indexed on its declaration |
| 120 | parameter | `qtype` | `test_cname_is_chased_and_the_client_gets_the_cname_plus_the_targets_address` | Bound in this function; direct calls indexed on its declaration |
| 120 | parameter | `address` | `test_cname_is_chased_and_the_client_gets_the_cname_plus_the_targets_address` | Bound in this function; direct calls indexed on its declaration |
| 136 | function | `test_the_www_variant_of_a_safesearch_name_is_redirected_too` | `<module>` | pytest collection |
| 136 | parameter | `ss_booted` | `test_the_www_variant_of_a_safesearch_name_is_redirected_too` | Bound in this function; direct calls indexed on its declaration |
| 144 | function | `test_the_first_upstream_query_is_the_clients_own_bytes_and_the_chase_is_a_fresh_recursive_one` | `<module>` | pytest collection |
| 145 | parameter | `ss_booted` | `test_the_first_upstream_query_is_the_clients_own_bytes_and_the_chase_is_a_fresh_recursive_one` | Bound in this function; direct calls indexed on its declaration |
| 157 | function | `test_the_chase_has_no_edns_when_the_client_has_none` | `<module>` | pytest collection |
| 157 | parameter | `ss_booted` | `test_the_chase_has_no_edns_when_the_client_has_none` | Bound in this function; direct calls indexed on its declaration |
| 163 | function | `_dnssec_ok_bits` | `<module>` | test_safesearch.py:178,179 |
| 163 | parameter | `wire` | `_dnssec_ok_bits` | Bound in this function; direct calls indexed on its declaration |
| 173 | function | `test_the_chase_carries_the_clients_dnssec_ok_bit_or_no_opt_at_all` | `<module>` | pytest collection |
| 174 | parameter | `ss_booted` | `test_the_chase_carries_the_clients_dnssec_ok_bit_or_no_opt_at_all` | Bound in this function; direct calls indexed on its declaration |
| 174 | parameter | `client_edns` | `test_the_chase_carries_the_clients_dnssec_ok_bit_or_no_opt_at_all` | Bound in this function; direct calls indexed on its declaration |
| 174 | parameter | `client_do` | `test_the_chase_carries_the_clients_dnssec_ok_bit_or_no_opt_at_all` | Bound in this function; direct calls indexed on its declaration |
| 174 | parameter | `chase` | `test_the_chase_carries_the_clients_dnssec_ok_bit_or_no_opt_at_all` | Bound in this function; direct calls indexed on its declaration |
| 178 | IfExp | `client_edns` | `test_the_chase_carries_the_clients_dnssec_ok_bit_or_no_opt_at_all` | test_safesearch.py:173 |
| 182 | function | `test_other_query_types_for_a_safesearch_name_are_relayed_untouched` | `<module>` | pytest collection |
| 182 | parameter | `ss_booted` | `test_other_query_types_for_a_safesearch_name_are_relayed_untouched` | Bound in this function; direct calls indexed on its declaration |
| 190 | function | `test_a_target_the_dnsbl_blocks_gets_the_block_answer_for_the_safesearch_name` | `<module>` | pytest collection |
| 190 | parameter | `ss_booted` | `test_a_target_the_dnsbl_blocks_gets_the_block_answer_for_the_safesearch_name` | Bound in this function; direct calls indexed on its declaration |
| 200 | function | `test_a_chase_without_an_address_gets_the_baked_address` | `<module>` | pytest collection |
| 200 | parameter | `ss_booted` | `test_a_chase_without_an_address_gets_the_baked_address` | Bound in this function; direct calls indexed on its declaration |
| 200 | parameter | `name` | `test_a_chase_without_an_address_gets_the_baked_address` | Bound in this function; direct calls indexed on its declaration |
| 213 | function | `test_aaaa_without_an_address_gets_the_baked_v6` | `<module>` | pytest collection |
| 213 | parameter | `ss_booted` | `test_aaaa_without_an_address_gets_the_baked_v6` | Bound in this function; direct calls indexed on its declaration |
| 218 | function | `test_no_chased_address_and_no_baked_address_leaves_the_client_the_lone_cname` | `<module>` | pytest collection |
| 218 | parameter | `ss_booted` | `test_no_chased_address_and_no_baked_address_leaves_the_client_the_lone_cname` | Bound in this function; direct calls indexed on its declaration |
| 230 | function | `test_a_module_that_keeps_asking_for_restarts_gets_one_chase_then_servfail` | `<module>` | pytest collection |
| 231 | parameter | `ss_booted` | `test_a_module_that_keeps_asking_for_restarts_gets_one_chase_then_servfail` | Bound in this function; direct calls indexed on its declaration |
| 231 | parameter | `monkeypatch` | `test_a_module_that_keeps_asking_for_restarts_gets_one_chase_then_servfail` | Bound in this function; direct calls indexed on its declaration |
| 233 | function | `restart_forever` | `test_a_module_that_keeps_asking_for_restarts_gets_one_chase_then_servfail` | test_safesearch.py:243 |
| 233 | parameter | `id` | `test_a_module_that_keeps_asking_for_restarts_gets_one_chase_then_servfail.restart_forever` | Bound in this function; direct calls indexed on its declaration |
| 233 | parameter | `event` | `test_a_module_that_keeps_asking_for_restarts_gets_one_chase_then_servfail.restart_forever` | Bound in this function; direct calls indexed on its declaration |
| 233 | parameter | `qstate` | `test_a_module_that_keeps_asking_for_restarts_gets_one_chase_then_servfail.restart_forever` | Bound in this function; direct calls indexed on its declaration |
| 233 | parameter | `qdata` | `test_a_module_that_keeps_asking_for_restarts_gets_one_chase_then_servfail.restart_forever` | Bound in this function; direct calls indexed on its declaration |
| 234 | If | `event == shim.MODULE_EVENT_NEW` | `test_a_module_that_keeps_asking_for_restarts_gets_one_chase_then_servfail.restart_forever` | test_safesearch.py:233,243 |
| 250 | function | `test_a_restart_with_nothing_planted_is_servfail_without_a_chase` | `<module>` | pytest collection |
| 251 | parameter | `ss_booted` | `test_a_restart_with_nothing_planted_is_servfail_without_a_chase` | Bound in this function; direct calls indexed on its declaration |
| 251 | parameter | `monkeypatch` | `test_a_restart_with_nothing_planted_is_servfail_without_a_chase` | Bound in this function; direct calls indexed on its declaration |
| 251 | parameter | `name` | `test_a_restart_with_nothing_planted_is_servfail_without_a_chase` | Bound in this function; direct calls indexed on its declaration |
| 253 | function | `restart` | `test_a_restart_with_nothing_planted_is_servfail_without_a_chase` | pfb_dns_proxy.py:403,698; test_frontend_e2e.py:277,281; test_safesearch.py:3,132,257; pfb_unbound.py:569,595,630,632,895 (+19); pfblockerng.inc:4108,4128,9657,10870,11152 (+37); pfblockerng.sh:382 |
| 253 | parameter | `id` | `test_a_restart_with_nothing_planted_is_servfail_without_a_chase.restart` | Bound in this function; direct calls indexed on its declaration |
| 253 | parameter | `event` | `test_a_restart_with_nothing_planted_is_servfail_without_a_chase.restart` | Bound in this function; direct calls indexed on its declaration |
| 253 | parameter | `qstate` | `test_a_restart_with_nothing_planted_is_servfail_without_a_chase.restart` | Bound in this function; direct calls indexed on its declaration |
| 253 | parameter | `qdata` | `test_a_restart_with_nothing_planted_is_servfail_without_a_chase.restart` | Bound in this function; direct calls indexed on its declaration |
| 254 | IfExp | `event == shim.MODULE_EVENT_NEW` | `test_a_restart_with_nothing_planted_is_servfail_without_a_chase.restart` | pfb_dns_proxy.py:403,698; test_frontend_e2e.py:277,281; test_safesearch.py:3,132,253,257; pfb_unbound.py:569,595,630,632,895 (+19); pfblockerng.inc:4108,4128,9657,10870,11152 (+37); pfblockerng.sh:382 |
| 266 | function | `test_the_chase_reaches_unbound_behind_the_same_proxyv2_header_as_the_clients_query` | `<module>` | pytest collection |
| 266 | parameter | `ss_booted` | `test_the_chase_reaches_unbound_behind_the_same_proxyv2_header_as_the_clients_query` | Bound in this function; direct calls indexed on its declaration |
| 267 | function | `scenario` | `test_the_chase_reaches_unbound_behind_the_same_proxyv2_header_as_the_clients_query` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 272 | Try | `Try` | `test_the_chase_reaches_unbound_behind_the_same_proxyv2_header_as_the_clients_query.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 282 | For | `(udp, tcp)` | `test_the_chase_reaches_unbound_behind_the_same_proxyv2_header_as_the_clients_query` | test_safesearch.py:266 |

### tests/dns_proxy/test_unbound_clause_shape.py

| Line | Unit | Name or guard | Owner | Search consumers |
|---|---|---|---|---|
| 22 | binding | `REPO` | `<module>` | test_unbound_clause_shape.py:23; pfblockerng.inc:6025 |
| 23 | binding | `MOVE_TEST` | `<module>` | test_unbound_clause_shape.py:53 |
| 26 | binding | `PREAMBLE` | `<module>` | test_unbound_clause_shape.py:121,130 |
| 46 | binding | `LOOPBACK_V4` | `<module>` | test_unbound_clause_shape.py:65,66 |
| 47 | binding | `LOOPBACK_V6` | `<module>` | test_unbound_clause_shape.py:67,68 |
| 48 | binding | `LISTEN` | `<module>` | test_unbound_clause_shape.py:74 |
| 51 | function | `_our_clause` | `<module>` | test_unbound_clause_shape.py:114,130 |
| 61 | function | `_sockets` | `<module>` | test_unbound_clause_shape.py:122,131 |
| 61 | parameter | `container` | `_sockets` | Bound in this function; direct calls indexed on its declaration |
| 64 | For | `(('tcp', 'tcp', LOOPBACK_V4, '127.0.0.1'), ('udp', 'udp', LOOPBACK_V4, '127.0.0.1'), ('tcp6', 'tcp', LOOPBACK_V6, '::1'), ('udp6', 'udp', LOOPBACK_V6, '::1'))` | `_sockets` | test_unbound_clause_shape.py:61,122,131 |
| 71 | For | `text.splitlines()[1:]` | `_sockets` | test_unbound_clause_shape.py:61,122,131 |
| 74 | If | `address == loopback and (proto == 'udp' or fields[3] == LISTEN)` | `_sockets` | test_unbound_clause_shape.py:61,122,131 |
| 80 | function | `_unbound` | `<module>` | test_unbound_clause_shape.py:121,130 |
| 80 | parameter | `conf_dir` | `_unbound` | Bound in this function; direct calls indexed on its declaration |
| 83 | If | `probe.returncode != 0` | `_unbound` | test_unbound_clause_shape.py:80,121,130 |
| 85 | If | `_docker('image', 'inspect', IMAGE).returncode != 0` | `_unbound` | test_unbound_clause_shape.py:80,121,130 |
| 87 | If | `build.returncode != 0` | `_unbound` | test_unbound_clause_shape.py:80,121,130 |
| 97 | If | `run.returncode != 0` | `_unbound` | test_unbound_clause_shape.py:80,121,130 |
| 100 | Try | `Try` | `_unbound` | test_unbound_clause_shape.py:80,121,130 |
| 108 | function | `_conf_dir` | `<module>` | test_unbound_clause_shape.py:121,130 |
| 108 | parameter | `tmp_path` | `_conf_dir` | Bound in this function; direct calls indexed on its declaration |
| 108 | parameter | `text` | `_conf_dir` | Bound in this function; direct calls indexed on its declaration |
| 113 | function | `test_clause_text_is_the_one_the_php_move_pins` | `<module>` | pytest collection |
| 119 | function | `test_without_our_clause_unbound_holds_loopback_53` | `<module>` | pytest collection |
| 119 | parameter | `tmp_path` | `test_without_our_clause_unbound_holds_loopback_53` | Bound in this function; direct calls indexed on its declaration |
| 128 | function | `test_with_our_clause_unbound_holds_only_loopback_5353_and_5354` | `<module>` | pytest collection |
| 128 | parameter | `tmp_path` | `test_with_our_clause_unbound_holds_only_loopback_5353_and_5354` | Bound in this function; direct calls indexed on its declaration |

### tests/dns_proxy/test_unbound_shim.py

| Line | Unit | Name or guard | Owner | Search consumers |
|---|---|---|---|---|
| 20 | binding | `PFB_UNBOUND` | `<module>` | test_unbound_shim.py:26 |
| 21 | binding | `STUB` | `<module>` | test_unbound_shim.py:35 |
| 24 | function | `_names_pfb_unbound_expects_injected` | `<module>` | test_unbound_shim.py:57,66 |
| 26 | For | `ast.parse(PFB_UNBOUND.read_text(encoding='utf-8')).body` | `_names_pfb_unbound_expects_injected` | test_unbound_shim.py:24,57,66 |
| 27 | If | `isinstance(node, ast.If) and isinstance(node.test, ast.Name) and (node.test.id == 'TYPE_CHECKING')` | `_names_pfb_unbound_expects_injected` | test_unbound_shim.py:24,57,66 |
| 28 | For | `node.body` | `_names_pfb_unbound_expects_injected` | test_unbound_shim.py:24,57,66 |
| 29 | If | `isinstance(stmt, ast.ImportFrom) and stmt.module == 'unboundmodule'` | `_names_pfb_unbound_expects_injected` | test_unbound_shim.py:24,57,66 |
| 34 | function | `_load_stub` | `<module>` | test_unbound_shim.py:63 |
| 43 | function | `_clean_registry` | `<module>` | No further lexical hit |
| 49 | function | `_qstate` | `<module>` | test_unbound_shim.py:113,133,147,152,163 (+10); unboundmodule.py:443,471 |
| 49 | parameter | `name` | `_qstate` | Bound in this function; direct calls indexed on its declaration |
| 49 | parameter | `qtype` | `_qstate` | Bound in this function; direct calls indexed on its declaration |
| 49 | parameter | `ip` | `_qstate` | Bound in this function; direct calls indexed on its declaration |
| 56 | function | `test_every_name_pfb_unbound_expects_is_provided` | `<module>` | pytest collection |
| 62 | function | `test_constants_carry_the_values_of_the_repo_stub` | `<module>` | pytest collection |
| 72 | function | `test_log_functions_write_to_the_real_stderr` | `<module>` | pytest collection |
| 72 | parameter | `monkeypatch` | `test_log_functions_write_to_the_real_stderr` | Bound in this function; direct calls indexed on its declaration |
| 84 | function | `test_register_inplace_callbacks_store_the_callable_per_kind` | `<module>` | pytest collection |
| 85 | function | `callback` | `test_register_inplace_callbacks_store_the_callable_per_kind` | pfb_dns_proxy.py:421; pfb_upstream_observer.py:10,56; pfsense_dot.py:91; unbound_shim.py:8,96,97,347,348 (+10); test_integration_unbound.py:501,616; test_unbound_shim.py:90,91,92,93,94 (+13); test_upstream_observer.py:4,5,60,61,99; pfb_unbound.py:1574,1577; pfblockerng.inc:470,485,5384,5486,5586 (+4); unboundmodule.py:26,178,180,200,202 (+8) |
| 85 | parameter | `_args` | `test_register_inplace_callbacks_store_the_callable_per_kind.callback` | Bound in this function; direct calls indexed on its declaration |
| 85 | parameter | `_kwargs` | `test_register_inplace_callbacks_store_the_callable_per_kind.callback` | Bound in this function; direct calls indexed on its declaration |
| 106 | function | `_retained` | `<module>` | test_unbound_shim.py:114,120 |
| 111 | function | `test_the_cache_calls_are_no_ops_that_remember_nothing` | `<module>` | pytest collection |
| 123 | function | `test_reply_callback_gets_the_client_address_in_repinfo` | `<module>` | pytest collection |
| 126 | function | `callback` | `test_reply_callback_gets_the_client_address_in_repinfo` | pfb_dns_proxy.py:421; pfb_upstream_observer.py:10,56; pfsense_dot.py:91; unbound_shim.py:8,96,97,347,348 (+10); test_integration_unbound.py:501,616; test_unbound_shim.py:85,90,91,92,93 (+13); test_upstream_observer.py:4,5,60,61,99; pfb_unbound.py:1574,1577; pfblockerng.inc:470,485,5384,5486,5586 (+4); unboundmodule.py:26,178,180,200,202 (+8) |
| 127 | parameter | `qinfo` | `test_reply_callback_gets_the_client_address_in_repinfo.callback` | Bound in this function; direct calls indexed on its declaration |
| 127 | parameter | `qstate` | `test_reply_callback_gets_the_client_address_in_repinfo.callback` | Bound in this function; direct calls indexed on its declaration |
| 127 | parameter | `rep` | `test_reply_callback_gets_the_client_address_in_repinfo.callback` | Bound in this function; direct calls indexed on its declaration |
| 127 | parameter | `rcode` | `test_reply_callback_gets_the_client_address_in_repinfo.callback` | Bound in this function; direct calls indexed on its declaration |
| 127 | parameter | `edns` | `test_reply_callback_gets_the_client_address_in_repinfo.callback` | Bound in this function; direct calls indexed on its declaration |
| 127 | parameter | `opts` | `test_reply_callback_gets_the_client_address_in_repinfo.callback` | Bound in this function; direct calls indexed on its declaration |
| 127 | parameter | `region` | `test_reply_callback_gets_the_client_address_in_repinfo.callback` | Bound in this function; direct calls indexed on its declaration |
| 127 | parameter | `kwargs` | `test_reply_callback_gets_the_client_address_in_repinfo.callback` | Bound in this function; direct calls indexed on its declaration |
| 139 | function | `test_a_raising_reply_callback_is_logged_not_propagated` | `<module>` | pytest collection |
| 139 | parameter | `monkeypatch` | `test_a_raising_reply_callback_is_logged_not_propagated` | Bound in this function; direct calls indexed on its declaration |
| 143 | function | `boom` | `test_a_raising_reply_callback_is_logged_not_propagated` | test_connection_limits.py:417,433; test_unbound_shim.py:146,172,175,347,351 |
| 143 | parameter | `_args` | `test_a_raising_reply_callback_is_logged_not_propagated.boom` | Bound in this function; direct calls indexed on its declaration |
| 143 | parameter | `_kwargs` | `test_a_raising_reply_callback_is_logged_not_propagated.boom` | Bound in this function; direct calls indexed on its declaration |
| 151 | function | `test_firing_a_kind_nobody_registered_is_a_no_op` | `<module>` | pytest collection |
| 155 | function | `test_query_response_callback_gets_the_qstate_and_the_response_as_pythonmod_passes_them` | `<module>` | pytest collection |
| 158 | function | `callback` | `test_query_response_callback_gets_the_qstate_and_the_response_as_pythonmod_passes_them` | pfb_dns_proxy.py:421; pfb_upstream_observer.py:10,56; pfsense_dot.py:91; unbound_shim.py:8,96,97,347,348 (+10); test_integration_unbound.py:501,616; test_unbound_shim.py:85,90,91,92,93 (+13); test_upstream_observer.py:4,5,60,61,99; pfb_unbound.py:1574,1577; pfblockerng.inc:470,485,5384,5486,5586 (+4); unboundmodule.py:26,178,180,200,202 (+8) |
| 158 | parameter | `qstate` | `test_query_response_callback_gets_the_qstate_and_the_response_as_pythonmod_passes_them.callback` | Bound in this function; direct calls indexed on its declaration |
| 158 | parameter | `response` | `test_query_response_callback_gets_the_qstate_and_the_response_as_pythonmod_passes_them.callback` | Bound in this function; direct calls indexed on its declaration |
| 158 | parameter | `kwargs` | `test_query_response_callback_gets_the_qstate_and_the_response_as_pythonmod_passes_them.callback` | Bound in this function; direct calls indexed on its declaration |
| 168 | function | `test_a_raising_query_response_callback_is_logged_not_propagated` | `<module>` | pytest collection |
| 168 | parameter | `monkeypatch` | `test_a_raising_query_response_callback_is_logged_not_propagated` | Bound in this function; direct calls indexed on its declaration |
| 172 | function | `boom` | `test_a_raising_query_response_callback_is_logged_not_propagated` | test_connection_limits.py:417,433; test_unbound_shim.py:143,146,175,347,351 |
| 172 | parameter | `_args` | `test_a_raising_query_response_callback_is_logged_not_propagated.boom` | Bound in this function; direct calls indexed on its declaration |
| 172 | parameter | `_kwargs` | `test_a_raising_query_response_callback_is_logged_not_propagated.boom` | Bound in this function; direct calls indexed on its declaration |
| 180 | function | `test_firing_query_response_with_nobody_registered_is_a_no_op` | `<module>` | pytest collection |
| 184 | function | `test_an_edns_option_reads_as_pythonmod_shows_it_to_the_module` | `<module>` | pytest collection |
| 187 | field write | `qstate.edns_opts_back_in_iter` | `test_an_edns_option_reads_as_pythonmod_shows_it_to_the_module` | pfb_dns_proxy.py:290; pfb_upstream_observer.py:89; unbound_shim.py:334,340,360; test_unbound_shim.py:185,188,213; test_upstream_observer.py:82; pfb_unbound.py:3892,3898 |
| 194 | function | `test_query_info_exposes_what_the_module_reads` | `<module>` | pytest collection |
| 203 | function | `test_qstate_exposes_client_address_through_the_mesh_reply_list` | `<module>` | pytest collection |
| 210 | function | `test_qstate_starts_unfinished_and_ext_state_is_indexable_per_module` | `<module>` | pytest collection |
| 222 | function | `test_dnsmessage_builds_rrsets_in_unbounds_rr_data_layout` | `<module>` | pytest collection |
| 238 | function | `test_rrsets_past_the_end_read_as_none_like_the_swig_wrapper` | `<module>` | pytest collection |
| 249 | function | `test_dnsmessage_with_an_unencodable_rr_fails_without_touching_return_msg` | `<module>` | pytest collection |
| 257 | function | `test_dnsmessage_aa_flag_marks_the_reply_authoritative` | `<module>` | pytest collection |
| 265 | function | `test_upstream_reply_becomes_return_msg_with_uncompressed_cname_rdata` | `<module>` | pytest collection |
| 288 | function | `test_upstream_edns_is_removed_from_the_message_like_createresponse_does` | `<module>` | pytest collection |
| 294 | function | `test_rrsig_is_attached_to_the_rrset_it_covers` | `<module>` | pytest collection |
| 306 | function | `test_replacement_message_keeps_the_sections_the_proxy_will_encode` | `<module>` | pytest collection |
| 318 | function | `test_install_injects_names_before_import_and_uninstall_restores` | `<module>` | pytest collection |
| 319 | parameter | `tmp_path` | `test_install_injects_names_before_import_and_uninstall_restores` | Bound in this function; direct calls indexed on its declaration |
| 319 | parameter | `monkeypatch` | `test_install_injects_names_before_import_and_uninstall_restores` | Bound in this function; direct calls indexed on its declaration |
| 332 | Try | `Try` | `test_install_injects_names_before_import_and_uninstall_restores` | test_unbound_shim.py:318 |
| 346 | function | `test_install_failure_leaves_nothing_behind` | `<module>` | pytest collection |
| 346 | parameter | `tmp_path` | `test_install_failure_leaves_nothing_behind` | Bound in this function; direct calls indexed on its declaration |
| 346 | parameter | `monkeypatch` | `test_install_failure_leaves_nothing_behind` | Bound in this function; direct calls indexed on its declaration |

### tests/dns_proxy/test_upstream_observer.py

| Line | Unit | Name or guard | Owner | Search consumers |
|---|---|---|---|---|
| 32 | binding | `OBSERVER` | `<module>` | test_upstream_observer.py:54 |
| 33 | binding | `T` | `<module>` | test_integration_unbound.py:54,231,232,233; test_upstream_observer.py:391,397; pfblockerng.sh:100 |
| 35 | binding | `NXDOMAIN_RECURSIVE` | `<module>` | test_upstream_observer.py:76,117,177 |
| 36 | binding | `EDE15_BLOCKED` | `<module>` | test_upstream_observer.py:77,109,118,178,230 (+2) |
| 37 | binding | `CLIENT` | `<module>` | test_frontend_e2e.py:34,49,107,124,172 (+2); test_no_module.py:37,55; test_safesearch.py:32,100; test_upstream_observer.py:75,114,174,198,324; pfblockerng.inc:6816 |
| 38 | binding | `MODULE_EVENT_REPLY` | `<module>` | test_upstream_observer.py:153 |
| 42 | type | `Observer` | `<module>` | test_upstream_observer.py:48,66,96,103,124 (+4) |
| 43 | field | `module` | `Observer` | pfb_dns_proxy.py:19,22,25,27,33 (+34); pfb_upstream_observer.py:12; unbound_shim.py:4,56,158,320,360 (+7); conftest.py:8,22,44,46,48 (+5); frontend_constants.py:37,58,79; hang_guard.py:5; test_connection_limits.py:196,229,256,276,301 (+4); test_dnswire.py:142; test_dot.py:231,232,233,276; test_frontend_e2e.py:50,62,136,257,259 (+17); test_hostile.py:78,155,194,222,282 (+3); test_integration_unbound.py:74,77,206,208,212 (+7); test_listen_errors.py:47,52,56,57,58 (+1); test_no_module.py:3,37,44,53,54 (+9); test_privilege_drop.py:76,77,78,125,152 (+4); test_safesearch.py:3,4,83,84,101 (+7); test_unbound_shim.py:29,37,38,39,107 (+5); test_upstream_observer.py:6,38,51,56,58 (+21); pfb_unbound.py:48,402,596,670,681 (+31); pfblockerng.inc:886,1349,2493,3555,4108 (+45); pfblockerng.sh:392; pfb_python.sh:8; unboundmodule.py:4,11,115,119,120 (+9); test_smoke_dns_proxy.py:6,20,38,104,112 (+17); pyproject.toml:161,204 |
| 44 | field | `registered` | `Observer` | unbound_shim.py:347,359; test_upstream_observer.py:53,61,66,98,111 (+3); pfblockerng.inc:130,279,3593,7699,7700 (+15); test_smoke_dns_proxy.py:299; DnsProxyResolverMoveTest.php:14 |
| 48 | function | `observer` | `<module>` | pfb_dns_proxy.py:14,26,95,268,429 (+1); test_integration_unbound.py:71,74,77,78,164 (+10); test_no_module.py:2,250,277,286,294 (+3); test_upstream_observer.py:1,38,96,97,98 (+21); pfblockerng.inc:9874,9959,12285,12531,12535 (+5); test_smoke_dns_proxy.py:655,707,711,727,735 (+1) |
| 57 | For | `shim.__all__` | `observer` | pfb_dns_proxy.py:14,26,95,268,429 (+1); test_integration_unbound.py:71,74,77,78,164 (+10); test_no_module.py:2,250,277,286,294 (+3); test_upstream_observer.py:1,38,48,96,97 (+22); pfblockerng.inc:9874,9959,12285,12531,12535 (+5); test_smoke_dns_proxy.py:655,707,711,727,735 (+1) |
| 60 | function | `register` | `observer` | pfb_upstream_observer.py:56; unbound_shim.py:96,100; conftest.py:42; frontend_helpers.py:148,149; test_listen_errors.py:61; test_no_module.py:244; test_upstream_observer.py:64,387; pfb_unbound.py:1574; pfblockerng.inc:8561,18407; pyproject.toml:126 |
| 60 | parameter | `callback` | `observer.register` | Bound in this function; direct calls indexed on its declaration |
| 60 | parameter | `env` | `observer.register` | Bound in this function; direct calls indexed on its declaration |
| 60 | parameter | `id` | `observer.register` | Bound in this function; direct calls indexed on its declaration |
| 68 | If | `sock is not None` | `observer` | pfb_dns_proxy.py:14,26,95,268,429 (+1); test_integration_unbound.py:71,74,77,78,164 (+10); test_no_module.py:2,250,277,286,294 (+3); test_upstream_observer.py:1,38,48,96,97 (+22); pfblockerng.inc:9874,9959,12285,12531,12535 (+5); test_smoke_dns_proxy.py:655,707,711,727,735 (+1) |
| 72 | function | `_upstream_response` | `<module>` | test_upstream_observer.py:108,131,140,158,317 |
| 73 | parameter | `name` | `_upstream_response` | Bound in this function; direct calls indexed on its declaration |
| 74 | parameter | `qtype` | `_upstream_response` | Bound in this function; direct calls indexed on its declaration |
| 75 | parameter | `client` | `_upstream_response` | Bound in this function; direct calls indexed on its declaration |
| 76 | parameter | `flags` | `_upstream_response` | Bound in this function; direct calls indexed on its declaration |
| 77 | parameter | `options` | `_upstream_response` | Bound in this function; direct calls indexed on its declaration |
| 82 | field write | `qstate.edns_opts_back_in_iter` | `_upstream_response` | pfb_dns_proxy.py:290; pfb_upstream_observer.py:89; unbound_shim.py:334,340,360; test_unbound_shim.py:185,187,188,213; pfb_unbound.py:3892,3898 |
| 86 | function | `_listen` | `<module>` | test_upstream_observer.py:107 |
| 86 | parameter | `path` | `_listen` | Bound in this function; direct calls indexed on its declaration |
| 96 | function | `test_the_observer_registers_the_upstream_response_callback_and_nothing_else` | `<module>` | pytest collection |
| 96 | parameter | `observer` | `test_the_observer_registers_the_upstream_response_callback_and_nothing_else` | Bound in this function; direct calls indexed on its declaration |
| 102 | function | `test_the_observer_sends_the_raw_upstream_facts_in_one_datagram` | `<module>` | pytest collection |
| 103 | parameter | `observer` | `test_the_observer_sends_the_raw_upstream_facts_in_one_datagram` | Bound in this function; direct calls indexed on its declaration |
| 103 | parameter | `tmp_path` | `test_the_observer_sends_the_raw_upstream_facts_in_one_datagram` | Bound in this function; direct calls indexed on its declaration |
| 103 | parameter | `monkeypatch` | `test_the_observer_sends_the_raw_upstream_facts_in_one_datagram` | Bound in this function; direct calls indexed on its declaration |
| 123 | function | `test_resolution_goes_on_when_the_proxy_is_not_listening` | `<module>` | pytest collection |
| 124 | parameter | `observer` | `test_resolution_goes_on_when_the_proxy_is_not_listening` | Bound in this function; direct calls indexed on its declaration |
| 124 | parameter | `tmp_path` | `test_resolution_goes_on_when_the_proxy_is_not_listening` | Bound in this function; direct calls indexed on its declaration |
| 124 | parameter | `monkeypatch` | `test_resolution_goes_on_when_the_proxy_is_not_listening` | Bound in this function; direct calls indexed on its declaration |
| 124 | parameter | `listener` | `test_resolution_goes_on_when_the_proxy_is_not_listening` | Bound in this function; direct calls indexed on its declaration |
| 127 | If | `listener != 'no socket file'` | `test_resolution_goes_on_when_the_proxy_is_not_listening` | test_upstream_observer.py:123 |
| 134 | function | `test_a_response_the_observer_cannot_describe_resolves_on_and_says_so` | `<module>` | pytest collection |
| 135 | parameter | `observer` | `test_a_response_the_observer_cannot_describe_resolves_on_and_says_so` | Bound in this function; direct calls indexed on its declaration |
| 135 | parameter | `monkeypatch` | `test_a_response_the_observer_cannot_describe_resolves_on_and_says_so` | Bound in this function; direct calls indexed on its declaration |
| 141 | field write | `qstate.qinfo` | `test_a_response_the_observer_cannot_describe_resolves_on_and_says_so` | pfb_dns_proxy.py:288,289,291,398,402; pfb_upstream_observer.py:86,87; unbound_shim.py:110,114,231,235,241 (+5); test_frontend_e2e.py:115,117; test_hostile.py:311; test_safesearch.py:88,89,92,93,237 (+1); test_unbound_shim.py:116,127,129,135,195 (+6); pfb_unbound.py:2665,2666,2667,2676,2679 (+43); unboundmodule.py:190,271,294,317,325 (+4) |
| 157 | function | `test_the_observer_is_a_pass_through_in_unbounds_module_chain` | `<module>` | pytest collection |
| 157 | parameter | `observer` | `test_the_observer_is_a_pass_through_in_unbounds_module_chain` | Bound in this function; direct calls indexed on its declaration |
| 157 | parameter | `event` | `test_the_observer_is_a_pass_through_in_unbounds_module_chain` | Bound in this function; direct calls indexed on its declaration |
| 157 | parameter | `state` | `test_the_observer_is_a_pass_through_in_unbounds_module_chain` | Bound in this function; direct calls indexed on its declaration |
| 165 | function | `test_the_observer_and_the_proxy_agree_on_the_socket_name` | `<module>` | pytest collection |
| 165 | parameter | `observer` | `test_the_observer_and_the_proxy_agree_on_the_socket_name` | Bound in this function; direct calls indexed on its declaration |
| 172 | function | `_report` | `<module>` | test_upstream_observer.py:193,211,212,218,223 (+22) |
| 172 | parameter | `overrides` | `_report` | Bound in this function; direct calls indexed on its declaration |
| 183 | function | `_frontend` | `<module>` | test_upstream_observer.py:193,210,218,223,272 (+6) |
| 183 | parameter | `booted` | `_frontend` | Bound in this function; direct calls indexed on its declaration |
| 187 | function | `_upstream_blocks` | `<module>` | test_integration_unbound.py:556,565,584,609,610 (+1); test_upstream_observer.py:194,213,219,224,274 (+4) |
| 187 | parameter | `booted` | `_upstream_blocks` | Bound in this function; direct calls indexed on its declaration |
| 192 | function | `test_a_reported_upstream_block_is_logged_as_the_module_logs_one` | `<module>` | pytest collection |
| 192 | parameter | `fwd_booted` | `test_a_reported_upstream_block_is_logged_as_the_module_logs_one` | Bound in this function; direct calls indexed on its declaration |
| 209 | function | `test_a_report_of_an_ordinary_response_logs_nothing` | `<module>` | pytest collection |
| 209 | parameter | `fwd_booted` | `test_a_report_of_an_ordinary_response_logs_nothing` | Bound in this function; direct calls indexed on its declaration |
| 216 | function | `test_a_reported_block_is_not_logged_while_the_resolver_is_not_forwarding` | `<module>` | pytest collection |
| 216 | parameter | `booted` | `test_a_reported_block_is_not_logged_while_the_resolver_is_not_forwarding` | Bound in this function; direct calls indexed on its declaration |
| 222 | function | `test_a_report_without_a_client_is_logged_against_the_resolver` | `<module>` | pytest collection |
| 222 | parameter | `fwd_booted` | `test_a_report_without_a_client_is_logged_against_the_resolver` | Bound in this function; direct calls indexed on its declaration |
| 227 | function | `_block_option_of_hex_size` | `<module>` | test_upstream_observer.py:263,283 |
| 227 | parameter | `digits` | `_block_option_of_hex_size` | Bound in this function; direct calls indexed on its declaration |
| 233 | function | `_block_with_options` | `<module>` | test_upstream_observer.py:264,282 |
| 233 | parameter | `count` | `_block_with_options` | Bound in this function; direct calls indexed on its declaration |
| 238 | binding | `MALFORMED` | `<module>` | test_upstream_observer.py:268 |
| 269 | function | `test_a_malformed_report_is_dropped_and_the_next_good_one_is_still_logged` | `<module>` | pytest collection |
| 270 | parameter | `fwd_booted` | `test_a_malformed_report_is_dropped_and_the_next_good_one_is_still_logged` | Bound in this function; direct calls indexed on its declaration |
| 270 | parameter | `datagram` | `test_a_malformed_report_is_dropped_and_the_next_good_one_is_still_logged` | Bound in this function; direct calls indexed on its declaration |
| 287 | function | `test_a_report_exactly_at_a_size_cap_is_still_logged` | `<module>` | pytest collection |
| 287 | parameter | `fwd_booted` | `test_a_report_exactly_at_a_size_cap_is_still_logged` | Bound in this function; direct calls indexed on its declaration |
| 287 | parameter | `datagram` | `test_a_report_exactly_at_a_size_cap_is_still_logged` | Bound in this function; direct calls indexed on its declaration |
| 293 | function | `test_malformed_reports_are_warned_about_once_not_once_each` | `<module>` | pytest collection |
| 294 | parameter | `fwd_booted` | `test_malformed_reports_are_warned_about_once_not_once_each` | Bound in this function; direct calls indexed on its declaration |
| 294 | parameter | `capfd` | `test_malformed_reports_are_warned_about_once_not_once_each` | Bound in this function; direct calls indexed on its declaration |
| 297 | For | `range(5)` | `test_malformed_reports_are_warned_about_once_not_once_each` | test_upstream_observer.py:293 |
| 303 | function | `_row_logged` | `<module>` | test_upstream_observer.py:319,354 |
| 303 | parameter | `booted` | `_row_logged` | Bound in this function; direct calls indexed on its declaration |
| 303 | parameter | `name` | `_row_logged` | Bound in this function; direct calls indexed on its declaration |
| 309 | function | `test_what_the_observer_sends_over_the_socket_is_logged_by_the_proxy` | `<module>` | pytest collection |
| 309 | parameter | `fwd_booted` | `test_what_the_observer_sends_over_the_socket_is_logged_by_the_proxy` | Bound in this function; direct calls indexed on its declaration |
| 309 | parameter | `observer` | `test_what_the_observer_sends_over_the_socket_is_logged_by_the_proxy` | Bound in this function; direct calls indexed on its declaration |
| 312 | function | `scenario` | `test_what_the_observer_sends_over_the_socket_is_logged_by_the_proxy` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:323,330,339,348,358 (+4) |
| 315 | Try | `Try` | `test_what_the_observer_sends_over_the_socket_is_logged_by_the_proxy.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 327 | function | `test_the_socket_is_private_to_its_owner_and_gone_when_the_proxy_stops` | `<module>` | pytest collection |
| 327 | parameter | `tmp_path` | `test_the_socket_is_private_to_its_owner_and_gone_when_the_proxy_stops` | Bound in this function; direct calls indexed on its declaration |
| 327 | parameter | `fwd_booted` | `test_the_socket_is_private_to_its_owner_and_gone_when_the_proxy_stops` | Bound in this function; direct calls indexed on its declaration |
| 330 | function | `scenario` | `test_the_socket_is_private_to_its_owner_and_gone_when_the_proxy_stops` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,339,348,358 (+4) |
| 333 | Try | `Try` | `test_the_socket_is_private_to_its_owner_and_gone_when_the_proxy_stops.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 343 | function | `test_a_stale_socket_file_from_a_previous_proxy_is_replaced` | `<module>` | pytest collection |
| 343 | parameter | `tmp_path` | `test_a_stale_socket_file_from_a_previous_proxy_is_replaced` | Bound in this function; direct calls indexed on its declaration |
| 343 | parameter | `fwd_booted` | `test_a_stale_socket_file_from_a_previous_proxy_is_replaced` | Bound in this function; direct calls indexed on its declaration |
| 348 | function | `scenario` | `test_a_stale_socket_file_from_a_previous_proxy_is_replaced` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,358 (+4) |
| 351 | Try | `Try` | `test_a_stale_socket_file_from_a_previous_proxy_is_replaced.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 361 | function | `test_a_file_that_is_not_a_socket_is_never_removed` | `<module>` | pytest collection |
| 361 | parameter | `tmp_path` | `test_a_file_that_is_not_a_socket_is_never_removed` | Bound in this function; direct calls indexed on its declaration |
| 361 | parameter | `fwd_booted` | `test_a_file_that_is_not_a_socket_is_never_removed` | Bound in this function; direct calls indexed on its declaration |
| 365 | function | `scenario` | `test_a_file_that_is_not_a_socket_is_never_removed` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+4) |
| 377 | function | `quiet_boot` | `<module>` | test_listen_errors.py:51,112,127,141,160 (+1); test_upstream_observer.py:416,426 |
| 377 | parameter | `module_dir` | `quiet_boot` | Bound in this function; direct calls indexed on its declaration |
| 377 | parameter | `monkeypatch` | `quiet_boot` | Bound in this function; direct calls indexed on its declaration |
| 381 | function | `boot_without_log_files` | `quiet_boot` | test_dot.py:230,235; test_frontend_e2e.py:479,485; test_listen_errors.py:55,62; test_no_module.py:237,245; test_privilege_drop.py:74,84; test_upstream_observer.py:388 |
| 381 | parameter | `directory` | `quiet_boot.boot_without_log_files` | Bound in this function; direct calls indexed on its declaration |
| 391 | function | `_serving` | `<module>` | test_upstream_observer.py:421,434 |
| 391 | parameter | `module_dir` | `_serving` | Bound in this function; direct calls indexed on its declaration |
| 391 | parameter | `during` | `_serving` | Bound in this function; direct calls indexed on its declaration |
| 397 | function | `scenario` | `_serving` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+4) |
| 401 | Try | `Try` | `_serving.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 403 | If | `task.done()` | `_serving.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 405 | If | `not ready.done()` | `_serving.scenario` | test_connection_limits.py:194,213,227,242,255 (+13); test_dot.py:237,256,275,286; test_frontend_e2e.py:405,421,434,451,457 (+3); test_hostile.py:77,83,152,173,193 (+7); test_integration_unbound.py:231,239,259,264,277 (+19); test_listen_errors.py:69,86; test_no_module.py:126,139,159,169,176 (+5); test_privilege_drop.py:89,105; test_safesearch.py:267,281; test_upstream_observer.py:312,323,330,339,348 (+5) |
| 415 | function | `test_the_proxy_listens_for_the_observer_in_the_module_dir_while_it_serves` | `<module>` | pytest collection |
| 416 | parameter | `module_dir` | `test_the_proxy_listens_for_the_observer_in_the_module_dir_while_it_serves` | Bound in this function; direct calls indexed on its declaration |
| 416 | parameter | `quiet_boot` | `test_the_proxy_listens_for_the_observer_in_the_module_dir_while_it_serves` | Bound in this function; direct calls indexed on its declaration |
| 418 | function | `during` | `test_the_proxy_listens_for_the_observer_in_the_module_dir_while_it_serves` | test_connection_limits.py:129,153,335,350; test_upstream_observer.py:391,392,407,421,430 (+1); pfb_unbound.py:518,927,942,3397,4131 (+2); pfblockerng.inc:788,3633,3640,3868,3929 (+10); pfblockerng.sh:743; unboundmodule.py:346; pyproject.toml:105 |
| 418 | parameter | `_server` | `test_the_proxy_listens_for_the_observer_in_the_module_dir_while_it_serves.during` | Bound in this function; direct calls indexed on its declaration |
| 425 | function | `test_dns_is_served_without_upstream_block_logging_when_the_socket_cannot_be_made` | `<module>` | pytest collection |
| 426 | parameter | `module_dir` | `test_dns_is_served_without_upstream_block_logging_when_the_socket_cannot_be_made` | Bound in this function; direct calls indexed on its declaration |
| 426 | parameter | `quiet_boot` | `test_dns_is_served_without_upstream_block_logging_when_the_socket_cannot_be_made` | Bound in this function; direct calls indexed on its declaration |
| 426 | parameter | `capfd` | `test_dns_is_served_without_upstream_block_logging_when_the_socket_cannot_be_made` | Bound in this function; direct calls indexed on its declaration |
| 430 | function | `during` | `test_dns_is_served_without_upstream_block_logging_when_the_socket_cannot_be_made` | test_connection_limits.py:129,153,335,350; test_upstream_observer.py:391,392,407,418,421 (+1); pfb_unbound.py:518,927,942,3397,4131 (+2); pfblockerng.inc:788,3633,3640,3868,3929 (+10); pfblockerng.sh:743; unboundmodule.py:346; pyproject.toml:105 |
| 430 | parameter | `server` | `test_dns_is_served_without_upstream_block_logging_when_the_socket_cannot_be_made.during` | Bound in this function; direct calls indexed on its declaration |

