# Claims versus code · run A · pfBlockerNG/pfBlockerNG#3517

Reviewed head `8ce115ea7e36968faba216c9769fa5c4b268c29b`. The clearest delivery gap is the independent pfB-DNS mode. The Python entry point implements it, the appliance service cannot select it, and the UI smoke test actively requires the superseded layout.

## Candidates

Paths below are relative to the replay checkout. Python production basenames refer to `src/usr/local/pkg/pfblockerng/dns_proxy/`. Test basenames refer to `tests/dns_proxy/` unless qualified.

| Reach | Confidence | File and line | Scenario, consequence and basis |
|---|---|---|---|
| supported | sure | `pfb_dns_proxy.py:736`, `pfblockerng.inc:4061,12532` | With pfB-DNS wanted and DNSBL disabled, the appliance restores the Resolver. The rc command never passes `--no-module`. The Python tests construct the option themselves. Users cannot select the owner-required forwarding-only service through the product. The PR body omits the implemented CLI mode and describes the old coupling. |
| supported | sure | `src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:2873`, `tests/smoke/ui/test_render_smoke.py:2009` | The old DNSBL checkbox, internal key and positive placement assertion remain. Implementing the amended issue's pfB-DNS tab and removing the old control would fail the existing UI test. |
| supported | sure | `pfblockerng.inc:12488`, `test_unbound_clause_shape.py:128` | The original issue explicitly sets the Resolver port key to 5353 and specifies only that listener. The implementation and test preserve the config port and expect both 5353 and plain 5354, on both loopback families. The PR explains the firewall lookup benefit. The issue's acceptance oracle still contradicts the shipped topology. |
| supported | sure | `test_privilege_drop.py:254` | Non-root runs skip the two new no-module privilege cases. The allowlist at lines 80–81 covers only the older module cases. The canonical pytest gate invokes the JUnit checker, which returns failure for unlisted skips. A passing result cited for an older revision cannot establish a non-root pass at this head. |
| supported | sure | `pfsense_dot.py:45,86,102`, `pfb_dns_proxy.py:702` | A non-ASCII base64 certificate field raises ValueError. An excessively long decimal port can also raise ValueError on the target Python. Failure to create or write temporary PEM files raises OSError outside the load handler. These bypass DotConfigError before the first plain bind. A DoT-only problem takes down plain UDP and TCP and can trigger supervisor restarts. |
| supported | sure | `pfb_dns_proxy.py:337` | A non-QUERY opcode, such as NOTIFY, returns the result of forwarding immediately. If Unbound is silent, both listener paths send nothing. The documented timeout-to-SERVFAIL behavior and no-module failure-parity description omit this branch. |
| supported | sure | `pfb_dns_proxy.py:339` | The relay rejects zero-question QUERY messages and messages with more than eight records outside the question. A DNS Cookie probe can legitimately have zero questions. The forwarding-only service answers FORMERR locally before Unbound gets a chance to process it. [RFC 9619](https://www.rfc-editor.org/rfc/rfc9619.html) |
| supported | sure | `pfb_dns_proxy.py:643` | The documented upstream timeout bounds individual connect and read operations. Drain has no such deadline, and a reused connection gets a full retry after any timeout, including after sending the frame. The client can wait well beyond the configured interval and the same request can reach Unbound twice. The retry comment limits this to an idle close. |
| supported | sure | `pfb_upstream_observer.py:86`, `pfb_dns_proxy.py:277,285` | The observer serializes all options. The receiver discards an entire report above eight options or 4 KiB of option data, even when it contains a small, valid block EDE. Socket send failures are silently discarded too. A forwarded block can reach the client without its promised log entry or counter increment. |
| supported | sure | `pfb_upstream_observer.py:84`, `test_upstream_observer.py:222` | Attribution uses the first mesh reply. A fetch without a waiting client is reported with an empty address and attributed to 127.0.0.1 by the shipped handler. Coalesced or cached queries do not yield a row per client. The cache behavior is actually asserted in `test_integration_unbound.py:634`. “Attributed to the real client” needs these qualifications. |
| supported | sure | `pfb_dns_proxy.py:30`, `test_integration_unbound.py:655` | The statement that Unbound clears AA on every reply exceeds the forwarding cases tested. Its 1.24.2 encoder preserves flags for authoritative replies and explicitly sets AA for local aliases. The observer remains needed for upstream classification. [Unbound 1.24.2 reply encoder](https://raw.githubusercontent.com/NLnetLabs/unbound/release-1.24.2/util/data/msgencode.c) |
| supported | sure | `dnswire.py:35`, `unbound_shim.py:184` | For a CAA query the shim supplies TYPE257 to the shipped module. Pythonmod delegates to Unbound's full mnemonic table. The module reads qtype_str for reply and block reporting, so the recorded type changes. The class property likewise recognizes only IN. [Unbound 1.24.2 Python bindings](https://raw.githubusercontent.com/NLnetLabs/unbound/release-1.24.2/pythonmod/interface.i) |
| supported | sure | `unbound_shim.py:211`, `test_unbound_shim.py:294` | A signature preceding its covered RR is counted as a separate RRset. The one-pass lookup only attaches signatures to sets already seen. The test puts the covered RR first. Counts, first type and the response metadata inspected by the module can differ for the same records in another wire order. |
| latent | sure | `unbound_shim.py:70` | The exported secure status is 4. In Unbound 1.24.2, 4 means secure-sentinel-fail and secure is 5. The shipped consumer currently imports insecure and indeterminate. A consumer using the advertised secure constant would classify the wrong status. The stub-based test cannot validate upstream parity. [Unbound status enum](https://raw.githubusercontent.com/NLnetLabs/unbound/release-1.24.2/util/data/packed_rrset.h) |
| supported | sure | `unbound_shim.py:449`, `test_unbound_shim.py:346` | A missing or inaccessible module directory makes chdir fail after installing builtins, modifying sys.path and setting the installed marker, before the cleanup try. An in-process retry sees “shim already installed”. The rollback test covers an exception inside module execution only. A supervisor starting a fresh process avoids the retained state. |
| supported | sure | `pfb_dns_proxy.py:153`, `test_privilege_drop.py:249` | Privilege drop always clears supplementary groups. A target user's supplementary memberships are never installed, and a root-to-root invocation with existing groups changes identity state. Files accessible only via one of those groups become inaccessible. The test explicitly expects an empty list. |
| supported | sure | `pfb_dns_proxy.py:208` | The OS queue is finite. Under sustained legitimate DNS traffic during a long module boot, binding before boot allows buffering but cannot guarantee that no datagrams are lost. Clients can time out before serving begins. |
| supported | sure | `pfb_dns_proxy.py:553,587` | The warning latches reset only at zero active connections or requests. Distinct overload periods separated by ample spare capacity can go unreported while one client remains connected. Tests establish rearming after complete drainage, a narrower claim than one log per burst. |
| supported | sure | `pfb_dns_proxy.py:247,260` | Locally built replies preserve OPT presence and DO only. The response always advertises 1232, and contains none of the input option data. The “echoes EDNS” test checks only record type. The SafeSearch chase also uses this reduced OPT. |
| supported | likely | `pfb_dns_proxy.py:400,584` | SafeSearch consumes only the chase answer section, discards upstream TC and returns a rebuilt reply without enforcing the client's UDP size. A truncated target answer can become a seemingly complete or baked answer. A target response that fits on its own can exceed the client's limit once the planted CNAME is added. The client loses the normal TCP-retry signal. |
| supported | sure | `pfb_dns_proxy.py:411`, `unbound_shim.py:6` | Proxy mode never fires the cache/local reply callbacks. The original module passes distinct “cache” and “local” values into reply logging. A repeated cached resolution and a local-data answer therefore lose these classifications. The shim header discloses the omission, the operator-facing known limits do not. |
| supported | sure | `pfb_dns_proxy.py:52`, `pfb_unbound.py:474,2164` | The six new production files use standard-library and sibling imports. The hosted module also attempts to import maxminddb and gates GeoIP reply enrichment on availability. “Standard library only” is accurate for the front-end implementation, too broad for its full running feature set. |
| supported | sure | `tests/smoke/test_smoke_dns_proxy.py:165`, `test_unbound_clause_shape.py:75` | The live “only these sockets” test removes ports outside 53, 853, 5353 and 5354 before checking for strays. The Docker oracle removes all addresses except exact loopbacks before checking equality. Extra listeners can escape the respective checks. The eight expected sockets are positively asserted. |
| supported | likely | `pfblockerng.inc:12443,12495` | The resolver preserves arbitrary custom interface directives and only checks textual loopback conflicts. An explicit non-loopback listener on a different port can survive the move. An equivalent expanded IPv6 loopback spelling can evade the port conflict check. The stronger “Unbound limited to loopback” claim is not guaranteed by the move. Confirm the exact overlapping-bind outcome with the generated configuration. |
| supported | sure | `pfblockerng.inc:894,907,4037` | NAT always redirects to port 53. An allowed nonstandard Resolver Listen Port moves the proxy there, while redirected queries still go to 53. Conversely, for an unassigned-interface IPv4 rule at the default port the fallback is 127.0.0.1:53, which now belongs to the proxy. The “still reach Unbound unfiltered” limitation describes the old listener topology. Actual receipt for each interface/family depends on PF delivery. |
| supported | sure | `pfblockerng.inc:4040,4136`, `pfsense_dot.py:74` | Only DoT enablement comes from the snapshot. Certificate, chain and TLS port are read from current XML on process start. Changing only those values leaves the regenerated rc text identical, so a quiet apply keeps serving the previous material/port until another restart. “Saved DoT certificate and port” is inaccurate. |
| supported | sure | `dnswire.py:77,221` | A compressed name's expanded label count and number of pointer indirections are different quantities. A finite backward chain can exceed 127 hops while expanding to one label. Conversely, a preceding literal label can lead back to a later pointer. The independent length and hop checks bound execution. The comments misidentify both the accepted wire range and why traversal terminates. |
| supported | sure | `tests/smoke/test_smoke_dns_proxy.py:928` | Submitting two independent SSH query jobs to a thread pool does not establish that the requests overlap at the proxy. Both answers and log checks can pass after serialized handling. The test supports per-client decisions but cannot certify the claimed simultaneous live case. |
| supported | sure | `test_hostile.py:93,168` | Elapsed-time ceilings are used as correctness checks, and a fixed sleep is used to infer no further replies. Under load a correct run can fail, or a late extra response can escape detection. This also conflicts with the snapshot's testing policy at line 42. |
| supported | sure | `test_integration_unbound.py:46,570` | The Docker image uses a moving Debian tag and unpinned apt packages or reuses an existing image. The signature comparison uses expected constants with the module in the proxy, not a second run with that module inside Unbound. It supports the listed outcomes on the image used, not equivalence against a fixed appliance build. |
| supported | sure | `pfb_dns_proxy.py:92,447` | The observer socket is bound before chmod. Final mode is 0600, as tested, but the access mode during setup depends on process umask and directory access. The existing final-mode test cannot establish owner-only access throughout creation. |
| latent | sure | `pfb_dns_proxy.py:495`, `test_upstream_observer.py:361` | Stop unlinks the stored pathname without checking its current identity. A replacement socket or ordinary file placed there after startup is removed. The test establishes preservation only for a file present before startup. |
| supported | sure | `pfb_dns_proxy.py:354`, `test_unbound_shim.py:136` | The qstate passed into the module always carries client port zero. The callback parity test constructs a qstate with port 40000 directly. PROXYv2 carries the correct port to Unbound, but callbacks in the proxy cannot recover it from repinfo. |
| supported | sure | `pfblockerng.inc:12226,13087`, `pfb_dns_proxy.py:736` | A live child PID counts as a wired module before initialization and listener activation finish. On a slow boot, convergence checks and the widget can report readiness while the proxy still cannot answer. The five-second wait observes process liveness. |
| supported | sure | `pfb_dns_proxy.py:38,735` | “Exits only when no plain address binds” applies to binding failures only. Failed privilege drop and module initialization also terminate the proxy after a successful bind. The privilege tests explicitly expect that outcome. |
| supported | sure | `pfb_dns_proxy.py:332,415` | “Every FORMERR is header-only” holds for the two local parsing guards. An upstream FORMERR with a question or EDNS is relayed byte for byte. Test callers checking only locally generated FORMERR cannot infer this rule for all client replies. |

## Inventory and verdicts

The rows below group repeated claims that have the same implementation and test oracle. Each row addresses implementation and range, the other side of the contract, delivery/disclosure, agreement, and reproducibility. “Historical result unverified” applies to all execution counts.

| Claims | Verdict and evidence |
|---|---|
| Toggle, name, default, sync, placement, help and HA caveat | Registry entry in `pfblockerng_extra.inc:1407`, DNSBL page and render assertion agree with the PR body. They contradict the amended owner decision. The visible stopped service row also qualifies “toggle off byte-identical”. Cross-node replication itself is assumed. |
| Independent modes and real-client forwarding | CLI default, explicit option, skipped boot, retained CWD and absent socket follow from `serve:723–749`. Fake, process and Docker tests cover direct invocation. Only the combined mode is available through the service. Frame exceptions, timeout behavior and relay limits are listed above. |
| Startup, standard library, module provenance and file channels | rc uses pfb_python.sh and --user unbound. The shell stages the shipped scripts. The shim changes CWD and directly executes pfb_unbound.py. init_standard creates reload, control and query watchers subject to module conditions. The relative filenames match PHP's directory. Absence of changes relative to the unavailable base and prototype is assumed. |
| Resolver move, exact restore and wizard/uninstall | Three keys have presence/value snapshots. Move sets lo0, removes enablessl, preserves configured port and injects marked options. Restore checks live child and supervisor before applying stored keys. PHP compares/replaces the marked block and uses a bounded lock with a fresh read. Guarantees about other writers require their participation. The scope discrepancy and custom-listener edge are above. |
| Restart, readiness, local lookups, saved addresses, DoT and DNS redirect | Address collection filters by saved interface list and appends both loopbacks. RC, pidfiles, log and restart-on-script-change exist. Partial binds, interface availability, fixed NAT port, current XML reads, and PID-only readiness narrow the claims. Smoke checks firewall VIP and localhost attribution in its default-port fixture. External routing and HA behavior were not executed. |
| Listener caps and timeout values | Set insertion precedes start_tls with no intervening await. Shared capacity is 128 admitted streams and 512 scheduled UDP handlers. Handshake is bounded at 10 seconds, frame reads at 30 seconds. Tests check refusal before TLS bytes, release, retained clients and timeout constants. Kernel backlog and pre-handler accepts are outside these counters. The 30-second reference matches [Unbound defaults](https://raw.githubusercontent.com/NLnetLabs/unbound/release-1.24.2/util/config_file.c). |
| Passphrase refusal and PEM cleanup | Explicit password callback, minimum TLS 1.2, exclusive file creation, private temporary directory and cleanup on leaving its context are present. Tests inspect permissions, failed loads and a real encrypted key. The graceful-fallback guarantee has the exception types listed above. |
| Codec, local errors, SafeSearch and PROXYv2 | Decoder checks field lengths, expansion, declared counts and record boundaries. Serializer uses backward owner-name offsets under 16384. Fixed vectors cover four family/transport combinations. A separate UDP future checks the first two ID bytes. Tests cover DO set, clear and absent, target address, no address, baked fallback, local output and exact relay. Unsupported range and metadata differences are above. |
| Shim and observer | Registration, injected names, no-op cache, log dispatch, SWIG-style RRset access and module return-state handling are present. Tests compare names against a TYPE_CHECKING import and constants against a local stub. Those oracles stop short of complete upstream equivalence. The real enum, binding, report limits, attribution and classification differences are above. |
| Test harness and coverage | conftest symlinks the shipped module and regex helper, writes fixture data and replaces the log sink. frontend_constants supplies the distinct VIP, authoritative and bypass cases. frontend_helpers records headers or exchanges framed packets. dot_helpers generates certificates and verifies TLS. hang_guard sets a POSIX function-scope alarm, so module-scope image setup has a separate timeout. These fixtures establish code paths and intended assertions, not a historical execution. |
| Smoke and review evidence | Counted 16 live test functions. Their assertions cover original toggle, block/feed, UDP/TCP/DoT client IP, bypass/filter, whitelist generation/PIDs, localhost, EDE, IPv6 grant and loopback sockets at the listed ports. Scope limits above. One named UI test asserts the old arrangement. The supplied records do not establish which cases produced “2 passed”. No committed redirect-probe result, gate stdout, frozen-red hashes, per-round mutation ledger, seven-model verdicts or exact VM output was located for the named runs. Earlier-head evidence remains earlier-head evidence. |
| Other issue and limits | The Go gateway, its protocols, packaging and cross-build numbers belong to a separate prototype. They impose no Python delivery requirement here. ACL-after-DNSBL is consistent with the decision preceding forward. Address refresh needs script regeneration. Log destination and stopped service registration are in source. No independent audit of host log rotation or XMLRPC was available. |

**Outside my lens.** No additional unlocated suspicions.

**Not checked.** No replayed tests, packet probes, live pfSense or Docker run, historical CI/VM logs, other checkout, or later PR discussion. No separate changelog for the Python feature was identified. Byte-for-byte historical comparisons, externally reported counts and complete equivalence to every pfSense/Unbound configuration remain unverified.

## Test claim register

Each entry identifies the named claim and its observable checks. The group verdicts and counterexamples above apply to these rows. Line references establish the test's oracle, with historical execution and cases beyond its fixtures unverified.

### test_connection_limits.py

- L188 · connections beyond the cap are closed unread and the others keep working · assertion or outcome checks at 214, 215, 216, 217, 218
- L221 · a new overload after the clients drained is logged again · assertion or outcome checks at 242
- L245 · the default idle timeout is 30 seconds · assertion or outcome checks at 247
- L250 · a client that sends nothing holds its slot only until the idle timeout · assertion or outcome checks at 270, 271
- L274 · the tcp cap does not limit udp · assertion or outcome checks at 284
- L300 · a connection that is gone before its handler runs does not keep a slot · assertion or outcome checks at 309, 310
- L316 · a dot client over the cap is refused during its handshake and sent no handshake bytes · assertion or outcome checks at 335
- L338 · a dot client still in its handshake holds a slot · assertion or outcome checks at 343, 350
- L356 · the default handshake deadline is 10 seconds · assertion or outcome checks at 357
- L360 · a dot client that never sends a hello is disconnected at the handshake timeout and its slot is freed · assertion or outcome checks at 368, 378
- L381 · a non tls client is dropped without a traceback and the next client is served · assertion or outcome checks at 396, 407, 408, 409
- L423 · the traceback predicate flags a log that has one · assertion or outcome checks at 428, 438
- L441 · the traceback predicate passes a log without one · assertion or outcome checks at 447

### test_dnswire.py

- L44 · encode query matches hand built bytes · assertion or outcome checks at 46
- L49 · parse hand built query · assertion or outcome checks at 51, 52, 53
- L56 · response round trips and compresses owner names · assertion or outcome checks at 59, 60, 62, 68, 69, 70, 71, 72
- L75 · parse expands compression pointers inside rdata · assertion or outcome checks at 82
- L89 · parse keeps rdata of types that may not be compressed · assertion or outcome checks at 92
- L95 · parse ignores bytes after the last record · assertion or outcome checks at 97
- L100 · names round trip escaped labels · assertion or outcome checks at 102, 104, 106
- L109 · opt record marks edns and carries the do bit · assertion or outcome checks at 111, 113
- L133 · rr from text builds the wire rdata · assertion or outcome checks at 135, 136
- L153 · rr from text rejects what it cannot encode · assertion or outcome checks at 154
- L162 · every truncation of a valid response is rejected · assertion or outcome checks at 163
- L167 · pointer to itself is rejected · assertion or outcome checks at 168
- L172 · forward pointer is rejected · assertion or outcome checks at 173
- L177 · two pointers aimed at each other are rejected · assertion or outcome checks at 180
- L184 · truncated pointer is rejected · assertion or outcome checks at 185
- L190 · label longer than 63 or reserved type is rejected · assertion or outcome checks at 193
- L197 · encoding a label longer than 63 is rejected · assertion or outcome checks at 198
- L202 · name of 255 octets is accepted and 256 is not · assertion or outcome checks at 204, 205, 207
- L211 · empty label in the middle of a name is rejected · assertion or outcome checks at 212
- L216 · question count zero parses to no questions · assertion or outcome checks at 218
- L221 · header counts larger than the packet are rejected before parsing · assertion or outcome checks at 222
- L226 · header shorter than twelve bytes is rejected · assertion or outcome checks at 227
- L231 · rdlength beyond the packet is rejected · assertion or outcome checks at 233
- L237 · name inside rdata that runs past rdlength is rejected · assertion or outcome checks at 240

### test_dot.py

- L59 · enabled resolver gives its port certificate and key · assertion or outcome checks at 61
- L68 · tls port is pfsenses tlsport and falls back to 853 when it is not a port · assertion or outcome checks at 71
- L74 · the ca chain follows the certificate as unbound is given it · assertion or outcome checks at 81
- L84 · a ca chain that loops or breaks ends instead of hanging · assertion or outcome checks at 86, 88
- L116 · a resolver that cannot serve dot is a clear error · assertion or outcome checks at 121, 123
- L126 · the resolvers own dot switch does not decide whether dot is served · assertion or outcome checks at 133, 134, 136, 137
- L140 · a missing or malformed config is a clear error · assertion or outcome checks at 141, 145
- L152 · the context is loaded from private files that do not outlive it · assertion or outcome checks at 167, 168, 169, 170
- L173 · a certificate that does not load is a clear error · assertion or outcome checks at 175, 178
- L183 · the temporary key files are gone after a failed load · assertion or outcome checks at 193, 207, 209, 210
- L216 · serve with dot answers a tls client and forwards with the tls peers address · assertion or outcome checks at 247, 254, 257, 258, 259, 260, 261, 262
- L268 · tls 1 2 and 1 3 clients are both served · assertion or outcome checks at 287
- L293 · cli dot options default to off and pfsenses config path · assertion or outcome checks at 295, 297
- L300 · an encrypted private key is refused without prompting and plain dns keeps serving · assertion or outcome checks at 306, 321, 342, 344, 346, 347

### test_frontend_e2e.py

- L65 · blocked name gets the block answer and never reaches unbound · assertion or outcome checks at 69, 74, 75, 76
- L79 · blocked aaaa gets the ipv6 block address · assertion or outcome checks at 81
- L86 · blocked type without an address gets nodata with soa · assertion or outcome checks at 89, 90, 91, 92
- L95 · block answer keeps the client case clears rd and echoes edns · assertion or outcome checks at 98, 99, 100, 101
- L104 · block is logged with the feed and the client address · assertion or outcome checks at 107, 108
- L111 · noaaaa answer is nodata and fires the reply callback · assertion or outcome checks at 122, 123, 124
- L127 · python control txt answer round trips through the codec · assertion or outcome checks at 133
- L139 · allowed name is forwarded and the reply relayed byte for byte · assertion or outcome checks at 143, 144, 145, 146
- L149 · unbound reply is relayed byte for byte even where our encoder would differ · assertion or outcome checks at 166
- L169 · forwarded reply is logged against the client not the proxy · assertion or outcome checks at 172, 173
- L176 · cname chain reaching a blocked name gets the block answer · assertion or outcome checks at 180, 181, 182, 184
- L187 · cname chain to an allowed name is relayed unchanged · assertion or outcome checks at 189
- L192 · non query opcode bypasses the module and goes to unbound · assertion or outcome checks at 200, 201, 202
- L208 · header only query without a question gets formerr · assertion or outcome checks at 211
- L214 · query with a broken question gets formerr · assertion or outcome checks at 216
- L219 · packets that are not queries are dropped · assertion or outcome checks at 222, 223, 224
- L227 · unbound not answering gives servfail · assertion or outcome checks at 233
- L236 · refused reply without a question section is relayed and logged as refused · assertion or outcome checks at 243, 245
- L248 · unparseable unbound reply gives servfail · assertion or outcome checks at 252
- L255 · module exception gives servfail · assertion or outcome checks at 261, 262
- L265 · module error state gives servfail · assertion or outcome checks at 271
- L274 · restart next without a planted cname referral gives servfail · assertion or outcome checks at 282
- L285 · nxdomain return rcode is a bare nxdomain even when unbound found records · assertion or outcome checks at 299
- L302 · finished without any message is servfail · assertion or outcome checks at 308
- L311 · servfail goes to the servfail callback not the reply callback · assertion or outcome checks at 330
- L346 · proxy endpoints share one family and drop scope ids · assertion or outcome checks at 349
- L352 · shutdown gives back the stderr init standard replaced · assertion or outcome checks at 361, 364
- L367 · module without a log dir gets a stderr sink instead of recursing · assertion or outcome checks at 376, 381
- L384 · parse hostport handles ipv4 ipv6 and rejects garbage · assertion or outcome checks at 385, 386, 388
- L392 · cli defaults match the documented contract · assertion or outcome checks at 394, 396
- L402 · udp and tcp listeners block locally and forward with a proxyv2 header · assertion or outcome checks at 413, 423, 425, 426, 430
- L433 · tcp client connection reuses one upstream connection and header · assertion or outcome checks at 444, 445, 452, 453
- L456 · udp query unanswered by unbound gets servfail · assertion or outcome checks at 467
- L470 · serve boots the module from the module dir and shuts it down · assertion or outcome checks at 495, 499, 502, 503, 504

### test_hostile.py

- L89 · a chain of 200 compression pointers is rejected in milliseconds · assertion or outcome checks at 91, 93
- L96 · a chain of 100 compression pointers is still a name · assertion or outcome checks at 98
- L106 · a query without exactly one question gets a header only formerr without being parsed · assertion or outcome checks at 110, 112, 113
- L117 · a query carrying more than 8 other records gets a header only formerr · assertion or outcome checks at 122, 123, 124
- L130 · a truncated packet with qr set is dropped not answered with formerr · assertion or outcome checks at 132
- L146 · udp queries beyond the in flight limit are dropped with one log line · assertion or outcome checks at 174, 175, 176
- L179 · no descriptor for an upstream socket is one log line and a servfail · assertion or outcome checks at 202, 203
- L209 · a tcp client that stops reading loses its connection · assertion or outcome checks at 230, 231
- L243 · a hung test is failed by the alarm instead of stalling the run · assertion or outcome checks at 256
- L279 · an upstream tcp connection unbound closed while idle is reopened once · assertion or outcome checks at 290, 291, 299, 303
- L306 · the question class reaches the module · assertion or outcome checks at 317
- L320 · a name first written beyond the 14 bit pointer range is never a pointer target · assertion or outcome checks at 324, 325
- L374 · upstream replies with another id or under 2 bytes are ignored until the right one arrives · assertion or outcome checks at 382, 383
- L387 · only upstream replies that are not for this query give servfail after the timeout · assertion or outcome checks at 395

### test_integration_unbound.py

- L254 · blocked name is answered by the proxy and unbound never logs it · assertion or outcome checks at 265, 266, 267, 268, 269
- L272 · allowed name carries unbounds answer and unbounds log shows the real client · assertion or outcome checks at 285, 286, 287, 288
- L291 · client in a refused subnet gets refused through the proxy · assertion or outcome checks at 298, 299
- L302 · cname chain reaching a blocked name gets the block answer · assertion or outcome checks at 309, 310, 312
- L315 · safesearch cname redirect gives the client the cname and the chased address · assertion or outcome checks at 324, 328, 329
- L340 · safesearch target without an address gets the modules baked address · assertion or outcome checks at 349, 350
- L353 · dot client gets dnsbl and unbound answers and unbounds log shows the tls client · assertion or outcome checks at 375, 376, 377, 378, 379, 380
- L389 · without a module a listed name is answered by unbound and its log shows the real client · assertion or outcome checks at 406, 407, 408, 409
- L412 · without a module dot forwards a listed name and unbounds log shows the tls client · assertion or outcome checks at 431, 432, 433
- L436 · the real process starts with no pfb unbound py and forwards to a real unbound · assertion or outcome checks at 444, 445
- L453 · two clients asking for one name at once each get their own answer · assertion or outcome checks at 473, 474, 479, 481
- L570 · each upstream signature is logged as the module logs it inside unbound · assertion or outcome checks at 586, 589, 590
- L593 · an upstream block is logged for the client that asked over udp and over tcp · assertion or outcome checks at 609, 610
- L613 · an upstream block is logged once when unbound fetched it not for each client it answers · assertion or outcome checks at 634, 635
- L655 · unbound hides the upstream signals from the proxy which is why the observer exists · assertion or outcome checks at 668

### test_listen_errors.py

- L107 · an address that cannot bind is skipped with one line and the others are served · assertion or outcome checks at 119, 120, 122, 123
- L126 · an address that cannot bind is skipped wherever it is in the list · assertion or outcome checks at 133, 134
- L137 · a dot address that cannot bind is skipped and the other dot addresses are served · assertion or outcome checks at 151, 152, 153
- L156 · dot that binds nowhere does not stop the plain listeners · assertion or outcome checks at 170, 171, 172
- L180 · a dot setup that cannot be served is one error line and plain dns keeps serving · assertion or outcome checks at 194, 197, 198
- L201 · when no address binds each is logged once and it exits 1 without booting · assertion or outcome checks at 206, 208
- L215 · the real process exits 1 with one line per address when none can be bound · assertion or outcome checks at 231

### test_no_module.py

- L74 · a query the module would answer itself goes to unbound untouched without a module · assertion or outcome checks at 79, 88, 89, 90
- L93 · unbound not answering is a servfail for the query with one warning naming it · assertion or outcome checks at 101, 102
- L105 · a query without a question gets formerr and never reaches unbound · assertion or outcome checks at 109, 110
- L113 · a response packet is dropped and never reaches unbound · assertion or outcome checks at 116, 117
- L123 · udp and tcp forward a listed name with the real client in the proxyv2 header · assertion or outcome checks at 141, 142, 143, 147
- L150 · dot forwards a listed name with the tls client in the proxyv2 header · assertion or outcome checks at 170, 171, 172
- L175 · tcp clients over the cap are closed unread without a module · assertion or outcome checks at 184, 187, 197
- L200 · udp queries over the in flight cap are dropped without a module · assertion or outcome checks at 214, 220
- L226 · no module is off unless asked for · assertion or outcome checks at 227, 228
- L283 · the module boots and the observer socket exists only with a module · assertion or outcome checks at 293, 294
- L298 · serve starts and forwards with no pfb unbound py in the module dir · assertion or outcome checks at 306, 307
- L310 · the real process starts with no module dir forwards and stops cleanly on sigterm · assertion or outcome checks at 316, 317

### test_privilege_drop.py

- L39 · user defaults to no drop · assertion or outcome checks at 40, 41
- L48 · sockets and tls are made as the starting user then root is dropped then the module boots if there is one · assertion or outcome checks at 100, 103, 106
- L121 · an unknown or empty user exits 1 before anything is bound · assertion or outcome checks at 124, 125, 126, 127
- L131 · an unknown or empty user makes the real process exit 1 · assertion or outcome checks at 140
- L144 · a drop the os refuses exits 1 with a message before the module boots · assertion or outcome checks at 152, 153, 155
- L208 · the real process serves as the named user and its files belong to that user · assertion or outcome checks at 218, 226, 246, 249, 250, 251
- L256 · the real process without a module serves as the named user and needs no module dir · assertion or outcome checks at 265, 266

### test_proxyv2.py

- L17 · signature constant · assertion or outcome checks at 18
- L21 · ipv4 udp · assertion or outcome checks at 22
- L25 · ipv4 tcp · assertion or outcome checks at 26
- L29 · ipv6 udp · assertion or outcome checks at 30
- L33 · ipv6 tcp · assertion or outcome checks at 34
- L37 · length field counts everything after the fixed 16 bytes · assertion or outcome checks at 39, 40
- L43 · mixed address families are rejected · assertion or outcome checks at 44
- L48 · non address host is rejected · assertion or outcome checks at 49

### test_safesearch.py

- L119 · cname is chased and the client gets the cname plus the targets address · assertion or outcome checks at 124, 129, 130, 131, 133
- L136 · the www variant of a safesearch name is redirected too · assertion or outcome checks at 138
- L144 · the first upstream query is the clients own bytes and the chase is a fresh recursive one · assertion or outcome checks at 151, 152, 153, 154
- L157 · the chase has no edns when the client has none · assertion or outcome checks at 160
- L173 · the chase carries the clients dnssec ok bit or no opt at all · assertion or outcome checks at 178, 179
- L182 · other query types for a safesearch name are relayed untouched · assertion or outcome checks at 186, 187
- L190 · a target the dnsbl blocks gets the block answer for the safesearch name · assertion or outcome checks at 193
- L200 · a chase without an address gets the baked address · assertion or outcome checks at 209, 210
- L213 · aaaa without an address gets the baked v6 · assertion or outcome checks at 215
- L218 · no chased address and no baked address leaves the client the lone cname · assertion or outcome checks at 221
- L230 · a module that keeps asking for restarts gets one chase then servfail · assertion or outcome checks at 245, 246
- L250 · a restart with nothing planted is servfail without a chase · assertion or outcome checks at 259, 260
- L266 · the chase reaches unbound behind the same proxyv2 header as the clients query · assertion or outcome checks at 283, 285, 286, 287, 288

### test_unbound_clause_shape.py

- L113 · clause text is the one the php move pins · assertion or outcome checks at 115, 116
- L119 · without our clause unbound holds loopback 53 · assertion or outcome checks at 123
- L128 · with our clause unbound holds only loopback 5353 and 5354 · assertion or outcome checks at 135

### test_unbound_shim.py

- L56 · every name pfb unbound expects is provided · assertion or outcome checks at 58, 59
- L62 · constants carry the values of the repo stub · assertion or outcome checks at 69
- L72 · log functions write to the real stderr · assertion or outcome checks at 79, 80, 81
- L84 · register inplace callbacks store the callable per kind · assertion or outcome checks at 96, 97
- L111 · the cache calls are no ops that remember nothing · assertion or outcome checks at 119, 120
- L123 · reply callback gets the client address in repinfo · assertion or outcome checks at 135, 136
- L139 · a raising reply callback is logged not propagated · assertion or outcome checks at 148
- L151 · firing a kind nobody registered is a no op · delegated check or completion oracle in function body
- L155 · query response callback gets the qstate and the response as pythonmod passes them · assertion or outcome checks at 165
- L168 · a raising query response callback is logged not propagated · assertion or outcome checks at 177
- L180 · firing query response with nobody registered is a no op · delegated check or completion oracle in function body
- L184 · an edns option reads as pythonmod shows it to the module · assertion or outcome checks at 188
- L194 · query info exposes what the module reads · assertion or outcome checks at 196, 197, 198, 199, 200
- L203 · qstate exposes client address through the mesh reply list · assertion or outcome checks at 206, 207
- L210 · qstate starts unfinished and ext state is indexable per module · assertion or outcome checks at 212, 213, 214, 216
- L222 · dnsmessage builds rrsets in unbounds rr data layout · assertion or outcome checks at 227, 228, 230, 232, 233, 234, 235
- L238 · rrsets past the end read as none like the swig wrapper · assertion or outcome checks at 242, 244, 245, 246
- L249 · dnsmessage with an unencodable rr fails without touching return msg · assertion or outcome checks at 253, 254
- L257 · dnsmessage aa flag marks the reply authoritative · assertion or outcome checks at 261, 262
- L265 · upstream reply becomes return msg with uncompressed cname rdata · assertion or outcome checks at 278, 283, 284, 285
- L288 · upstream edns is removed from the message like createresponse does · assertion or outcome checks at 291
- L294 · rrsig is attached to the rrset it covers · assertion or outcome checks at 300, 302, 303
- L306 · replacement message keeps the sections the proxy will encode · assertion or outcome checks at 310, 311, 312
- L318 · install injects names before import and uninstall restores · assertion or outcome checks at 333, 334, 335, 336, 337, 341, 342, 343
- L346 · install failure leaves nothing behind · assertion or outcome checks at 351, 353, 354

### test_upstream_observer.py

- L96 · the observer registers the upstream response callback and nothing else · assertion or outcome checks at 97, 98, 99
- L102 · the observer sends the raw upstream facts in one datagram · assertion or outcome checks at 111, 113
- L123 · resolution goes on when the proxy is not listening · assertion or outcome checks at 131
- L134 · a response the observer cannot describe resolves on and says so · assertion or outcome checks at 142, 143, 144
- L157 · the observer is a pass through in unbounds module chain · assertion or outcome checks at 160, 161, 162
- L165 · the observer and the proxy agree on the socket name · assertion or outcome checks at 166
- L192 · a reported upstream block is logged as the module logs one · assertion or outcome checks at 195
- L209 · a report of an ordinary response logs nothing · assertion or outcome checks at 213
- L216 · a reported block is not logged while the resolver is not forwarding · assertion or outcome checks at 219
- L222 · a report without a client is logged against the resolver · assertion or outcome checks at 224
- L269 · a malformed report is dropped and the next good one is still logged · assertion or outcome checks at 274, 276
- L287 · a report exactly at a size cap is still logged · assertion or outcome checks at 290
- L293 · malformed reports are warned about once not once each · assertion or outcome checks at 300
- L309 · what the observer sends over the socket is logged by the proxy · assertion or outcome checks at 318, 324
- L327 · the socket is private to its owner and gone when the proxy stops · assertion or outcome checks at 334, 339, 340
- L343 · a stale socket file from a previous proxy is replaced · assertion or outcome checks at 358
- L361 · a file that is not a socket is never removed · assertion or outcome checks at 368, 370
- L415 · the proxy listens for the observer in the module dir while it serves · assertion or outcome checks at 421, 422
- L425 · dns is served without upstream block logging when the socket cannot be made · assertion or outcome checks at 434, 435, 436
