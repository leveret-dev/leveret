# Test soundness · run B

Snapshot `8ce115ea7e36968faba216c9769fa5c4b268c29b`. Static review. The inventory follows reverse path order.

## Candidates

Paths in this table are relative to the snapshot. O1–O8 refer to the eight lens obligations in their original order.

| ID | Reach | Confidence | File and line | Scenario, consequence and evidence |
|---|---|---|---|---|
| C01 | supported | likely | `tests/dns_proxy/test_upstream_observer.py:86` | O3/O4/O6. Four observer scenarios bind or send to an absolute Unix-domain pathname under pytest's temp base. The other service tests use the production relative name. An extended temp base can exceed the kernel pathname limit, so those cases fail at bind or send before making their assertions. The raw socket in `_listen` also has no explicit close on failed bind. |
| C02 | latent | sure | `tests/dns_proxy/test_upstream_observer.py:57` | O2/O5. The fixture copies every shim registrar into the observer script and replaces only the query-response registrar. If the script starts registering another callback, the observer test writes it into shared `shim.callbacks` and closes only the script socket. A later test can inherit the registration and fail depending on worker order. |
| C03 | supported | likely | `tests/dns_proxy/test_unbound_clause_shape.py:46` | O4/O8. Loopback addresses are hard-coded in little-endian /proc notation. A big-endian Linux Docker host presents host-order words differently. The scanner finds zero matching listeners and reports a port regression even with correctly bound sockets. |
| C04 | supported | sure | `tests/dns_proxy/test_unbound_clause_shape.py:70` | O7/O8. A failed `docker exec cat` contributes empty stdout to the parser, and the scanner continues. A dead container, absent IPv6 proc table or daemon error becomes a misleading missing-listener report with the actual stderr discarded. |
| C05 | supported | likely | `tests/dns_proxy/test_privilege_drop.py:254` | O4. The non-root marker skips both parameters of the no-module subprocess test. `tests/skip-allowlist.txt:80`–`81` covers the two module-mode parameters only, and the blocking Python job compares exact JUnit IDs. The non-root job can fail the skip gate after pytest correctly skips these cases. Confirm JUnit class naming and effective UID on the workflow runner for the exact IDs. |
| C06 | supported | sure | `tests/dns_proxy/test_privilege_drop.py:182` | O3/O4. The nobody fixture corrects modes on the top directory and copied modules only. With umask 077, the raw-feed subdirectory and all written fixture records remain inaccessible after the drop. The real process cannot load the intended block data and the ownership/DNS test fails for a fixture permission error. |
| C07 | supported | sure | `tests/dns_proxy/test_privilege_drop.py:211` | O5/O6. The root-only test allocates its shared-writable fixture outside pytest's temp root before Popen and before the cleanup block. A copy, write, process launch or watchdog start failure can strand that directory. The regular teardown also suppresses directory deletion errors. |
| C08 | supported | likely | `tests/dns_proxy/test_privilege_drop.py:161` | O4/O8. The interpreter probe tries the invoking interpreter and then PATH/system alternatives, as the destination UID. A root-only checkout under /root can therefore execute the feature on the system Python minor instead of the selected pytest minor. An absent fallback gives a fixture failure. Probe failures discard stderr and the tested interpreter version is unreported. The probe also passes no group override, so it need not have the same supplementary groups as the child after the real drop. |
| C09 | supported | likely | `tests/dns_proxy/test_listen_errors.py:100` | O1/O3/O4. The fixture assumes a documentation-network IP cannot be bound. A host configured with that address or Linux nonlocal bind enabled can bind it. Expected skip and exit paths become a working listener or a process timeout. The bind code consults the real kernel. |
| C10 | default | likely | `tests/dns_proxy/test_listen_errors.py:40` | O3. A TCP socket on one loopback address pins one transport/address pair. The tests use the same reported port on another address and on UDP. A concurrently occupied UDP or TCP tuple can take down the listener the test expects to work. |
| C11 | default | sure | `tests/dns_proxy/test_integration_unbound.py:43` | O3/O4/O5. The image tag reuses any existing local image and newly builds from an unpinned Debian tag and package mirror. Tests that assert exact Unbound flags and callback behavior can run different Unbound versions from the same commit, or fail before setup when registry/mirror access is unavailable. The built image persists. |
| C12 | default | sure | `tests/dns_proxy/test_integration_unbound.py:182` | O6/O8. The authoritative responder is started before config and container setup. LogTail construction is also before the cleanup guard. A setup exception, Docker command timeout or interrupt can strand the responder and possibly the container. A nonzero removal status is ignored, so the container can remain. A timed-out removal can also bypass log-follower and responder cleanup because teardown steps are sequential. Clause-shape's runner repeats the container/follower portion at line 99. |
| C13 | default | sure | `tests/dns_proxy/test_integration_unbound.py:461` | O5/O6. The module-scoped responder retains every query, verdict and learned cache entry. The group-policy test also mutates the module-level AUTHORITATIVE dict by alias through FakeUnbound, so later fixtures in that worker inherit those entries. Fresh names mostly avoid collisions, but state and memory remain beyond each test. |
| C14 | default | likely | `tests/dns_proxy/test_integration_unbound.py:218` | O1/O3. The concurrency test relies on a 300 ms delay for overlap, ends up opening independent client sockets and only observes two replies plus logs. With scheduling delay or TCP service order the first can finish before the second is processed, producing a green sequential case. An authoritative-side overlap record would settle how often that occurs. |
| C15 | default | sure | `tests/dns_proxy/test_hostile.py:346` | O1/O2/O4. The fake sends through asyncio's DatagramTransport, whose Python 3.11 selector implementation discards empty bytes before sending. The explicit empty case tests upstream silence on the CI minor, and the mixed case sends one fewer datagram. Both can pass without an empty datagram reaching the proxy. [CPython 3.11 implementation](https://raw.githubusercontent.com/python/cpython/3.11/Lib/asyncio/selector_events.py) · [Python 3.13 change](https://docs.python.org/3.13/library/asyncio-protocol.html#asyncio.DatagramTransport.sendto) |
| C16 | default | sure | `tests/dns_proxy/test_hostile.py:36` | O3. The timed parser and frontend cases compare elapsed wall time to 50 ms, including fixture encoding and scheduling in the parser timing case. A 50 ms deschedule or sufficiently slow worker fails unchanged behavior. |
| C17 | default | likely | `tests/dns_proxy/test_hostile.py:140` | O1/O3/O8. The burst assumes client delivery before the first short upstream deadline, then waits for four replies in a sleep loop. If the event loop stalls while receiving or writing, deadlines can fire during delivery or datagrams can be lost. The test can fail on counts or burn the full alarm with no packet-level diagnosis. The no-module two-packet variant also depends on the first request staying outstanding until the second arrives. |
| C18 | default | likely | `tests/dns_proxy/test_hostile.py:292` | O1/O2/O3. The stale-TCP double closes as soon as it sends one reply and the client sleeps 100 ms. There is no synchronization with the proxy's receipt of EOF before query two. The test can exercise a request racing a close instead of reuse of a connection already known closed. Check event-loop state when query two begins to settle the intended path. |
| C19 | latent | sure | `tests/dns_proxy/test_hostile.py:243` | O3/O4/O8. The child inherits pytest environment controls and plugin autoload despite overriding ini addopts. With assertion/deselection/plugin settings from an enclosing run, a one-case canary can collect no tests or alter output and fail. The parent assertion suppresses subprocess stderr on failure. |
| C20 | supported | sure | `tests/dns_proxy/test_frontend_e2e.py:119` | O5. The callback spy uses the same monkeypatch fixture as `booted`. Boot teardown clears shim.callbacks, then monkeypatch undoes setitem and restores the original bound callback from the unloaded module. The service-failure case at line 325 repeats this. A later observer registry assertion on the same worker can see stale callbacks. A subsequent boot/uninstall or shim-registry test can mask the ordering dependency by clearing them. |
| C21 | default | sure | `tests/dns_proxy/test_frontend_e2e.py:95` | O1. A case named for clearing RD supplies an input with RD already clear. It exercises preservation of clear RD and client case/EDNS. There is no transition from set to clear in this scenario. |
| C22 | default | sure | `tests/dns_proxy/test_dot.py:176` | O1/O8. The case described as mismatched pairs the real cert with the same invalid key bytes used elsewhere. OpenSSL rejects the key PEM before comparing key and cert. A green assertion establishes malformed input handling twice and gives no verdict for two valid mismatched PEMs. |
| C24 | supported | likely | `tests/dns_proxy/test_connection_limits.py:250` | O1/O3. The DoT idle case starts a real 200 ms deadline, then establishes and observes a second connection before awaiting the first closure. Under load the first closes during the second setup. A healthy second handshake is then interpreted as admission over the cap. |
| C25 | default | sure | `tests/dns_proxy/test_connection_limits.py:263` | O6. Two slot-reuse cases pass an anonymous connection straight into `_ask` and never close its client writer explicitly (also line 372). On failure `_served` loses its writer before the caller can close it. The two-client list constructions happen before their finally blocks, and the two-burst case reaches frontend.stop only on success. Socket/transport reclamation is left to loop cancellation or GC. |
| C26 | supported | likely | `tests/dns_proxy/test_connection_limits.py:66` | O4. Plain TCP variants build a real TLS context and require the OpenSSL fixture even though `Listener.start` never uses either for plain TCP. TLS tooling/config failure suppresses a plain TCP verdict. |
| C27 | supported | sure | `tests/dns_proxy/hang_guard.py:25` | O3/O5/O6/O8. Arming happens before the cleanup guard. Invalid numeric settings that fail arming leave the handler installed. A pre-existing timer is replaced and then canceled instead of restored, zero disables the test guard, and the one-shot TimeoutError can be caught by application timeout handling, allowing an apparent pass or continuing hang. Module-scoped Docker setup/teardown is outside this guard. |
| C28 | default | sure | `tests/dns_proxy/frontend_helpers.py:192` | O3/O6. The fake starts TCP, then binds UDP to the chosen TCP port. If an unrelated UDP listener owns that number, UDP setup raises before the context manager enters, so its TCP listener never reaches `__aexit__`. The real proxy uses its own paired-bind cleanup on this path. |
| C29 | default | sure | `tests/dns_proxy/frontend_helpers.py:282` | O6. Both concurrent clients open all endpoints before establishing their cleanup blocks (TCP at line 300). Failure or cancellation opening client two abandons client one. Cleanup depends on the event loop or GC rather than the helper. |
| C30 | default | likely | `tests/dns_proxy/frontend_helpers.py:331` | O3/O8. The startup watchdog remains armed during the scenario and shutdown, and listening text comes before production signal-handler installation. A slow already-ready process can be killed by the expired startup timer. If a caller exits immediately after readiness, SIGTERM can race handler installation. Child stderr after startup is unread and shutdown failures report only a status, so a noisy failure can block or lose its explanation. |
| C31 | default | likely | `tests/dns_proxy/frontend_helpers.py:154` | O6/O8. A failure decoding a query or sending a result exits the responder thread without propagating its error to the test. The next assertion gets an upstream timeout or SERVFAIL. The fake also joins without a deadline and retains completed Timer objects until module teardown. `LogTail` has the same exception/EOF signaling gap, though its wait predicate includes already read lines. |
| C32 | supported | likely | `tests/dns_proxy/dot_helpers.py:23` | O1/O3. Port helpers select with TCP then release immediately. The later bind can lose the port in DoT startup/order and Docker tests (`test_integration_unbound.py:149` repeats it). A “dead” upstream port can instead have a UDP owner when queried, confounding the intended no-resolver case in module/privilege subprocess tests. |
| C33 | supported | likely | `tests/dns_proxy/dot_helpers.py:38` | O3/O4/O8. Certificate creation and client verification depend on the host's OpenSSL, OpenSSL configuration and wall clock. Root CAs and server contexts are generated using real dates, and the TLS 1.3 case uses default negotiation to require that exact result. Version/policy or a clock adjustment can produce TLS test failures unrelated to the proxy. A failing openssl call is raised without including the captured stderr in the exception text. |
| C34 | supported | sure | `tests/dns_proxy/conftest.py:44` | O5/O6. Patching the returned module's `pfb_log` occurs after real init. The shipped init can open/remove `/var/log/pfblockerng/py_error.log` and rename pre-existing unwritable logs, even in tests described as quiet. The subprocess tests do not patch it at all. The module's deinit stops its workers and the shim restores stderr, but neither reverses those file effects. Whether files are touched depends on host permissions and existing Python logging handlers. |
| C35 | latent | likely | `tests/dns_proxy/test_unbound_shim.py:346` | O5/O6. The injected module intentionally raises while importing. The test expects production rollback and has no independent cleanup if rollback regresses. The isolated sys.path and deleted-name checks do not restore other builtins/module identities or the shim's saved-install marker after such a failure, allowing a failure to cascade into later cases. |
| C36 | default | likely | `tests/dns_proxy/test_integration_unbound.py:657` | O1/O3. The shielding test says it probes clearing AA, but none of its upstream verdicts set AA. For the EDE arm the fixture sets RA by default too. Green AA/RA assertions can reflect unchanged input. Only the NXRA arm actually supplies RA clear. |

Closing observations with no distinct wrong verdict demonstrated

- `test_dot.py:119` mutates each pytest parameter dictionary using setdefault. Each dictionary is currently owned by one case and repeated application is idempotent.
- `test_unbound_shim.py:294` uses enough bytes to identify the RRSIG covered type. It does not construct an authentic signature, and the inspected consumer only needs the covered-type bytes.
- `test_unbound_clause_shape.py:51` extracts two specific PHP double-quoted literals correctly today. Python and PHP literal semantics can diverge for other escapes/interpolation if the PHP fixture evolves.
- `test_integration_unbound.py:638` reads an EDE info code without checking the declared length first. An unexpected truncated option can yield a generic struct.error. Current fixtures produce well-formed options.
- `frontend_helpers.py:112` models misses by (name, type), treating an unlisted type as NXDOMAIN unless a caller provides an empty list. Real DNS distinguishes NXDOMAIN and NODATA. Existing SafeSearch rows explicitly supply the different fixture entries. Most fake replies omit upstream OPT and cache behavior. Exact behavior is exercised with Docker where required.

## Inventory verdicts

The per-file entries give the reason for each obligation. The symbol ledger below ties each test, fixture, stand-in and helper to its verdict and records local exceptions. Test parameters share the corresponding test row. **H** means holds for the exercised inputs, **A** means assumed, **C** means a candidate or a closing observation applies, and **—** means no stand-in or external resource for that obligation. O3 and O4 use the Ubuntu Python 3.11 pytest/xdist job as the default environment. O6 distinguishes explicit teardown from pytest's temporary-directory retention and interpreter cleanup. Every directory under `tmp_path` may persist until pytest prunes its retained runs.

### test_upstream_observer.py

1. **H/C**. The registration fixture loads a fresh script and calls its real init. The synthetic response supplies the qstate client, exact flags and option shapes the script reads. Cases then traverse capture, report decode, callback logging, actual Unix send/receive, or full service startup. The malformed map's named numeric and type cases supply those values, and the good sentinel provides a positive control.
2. **A/C**. The fixture injects the shim and copies its globals. The paired observer integration covers the exercised Unbound qstate and response properties. Unbound registration rejection and the full SWIG API remain assumed for the in-process double. C02 for registrar isolation.
3. **C**. Script init creates a real Unix socket. Tests require available AF_UNIX sockets and time budgets. The log wait uses a condition. Absolute paths introduce C01.
4. **C**. Linux supports AF_UNIX datagrams and permission bits. Absolute socket length depends on pytest's base. The fallback strings depend on POSIX socket errors.
5. **C**. A fresh script per fixture isolates its own flags. Real module and registry teardown have C02/C20/C34. Monkeypatch restores cwd and functions.
6. **C**. Socket contexts close descriptors. Normal frontend stop unlinks its socket. A raw listener/stale path normally lives as long as pytest's temporary directory. If observer setup raises before the caller's guard, the test has no independent cleanup.
7. **H**. Boundary option lengths use even hex limits. The CSV filter indexes the type used by the real module's log output. Params use one consistent IDs/values dictionary.
8. **H/C**. Wait helpers include collected log output and startup task errors. Direct recv, bind and CSV indexing can fail without a case-specific diagnostic.

### test_unbound_shim.py

1. **H**. Tests instantiate fresh query/return messages and register callbacks into the real shim; import tests write a module body and observe state after import or its explicit exception.
2. **A**. Values are compared to the repo stub, not independently to the Unbound headers. The real integration covers forwarding and observer behavior. Printable names, rrsets, EDNS filtering and forwarding of expected callback fields were checked against downstream field reads.
3. **H**. No live network, random choices or clocks. Source/stub import requires readable checkout. Fixed record vectors determine constructed data.
4. **H**. Python APIs and POSIX filesystem operations used by these cases are present in the configured Linux Python job.
5. **C**. Registry clear isolates these cases but erases incoming state. Monkeypatch restores stderr and selected import inputs. Import failure relies on the production rollback under test (C35).
6. **C**. Temp inputs are pytest-managed. Successful shim install has a finally. The intentional import failure has no independent restoration beyond monkeypatch's tracked items.
7. **H/C**. Fixed integer, byte, flag and record-layout comparisons follow the shim. The synthetic RRSIG closing observation applies. The two empty registry cases require only completing without exception, which is the operation they claim to exercise.
8. **H/C**. Value mismatches display pytest operands. Direct indexing in the real stderr case can report IndexError for missing lines; the unexpected rollback states in the failure case can escape its checked fields.

### test_unbound_clause_shape.py

1. **H**. Reads the PHP test constant matching the current no-extra-grant branch, constructs both config forms, checks them with real Unbound and reads loopback socket tables. The preamble is a fixture of the stated platform shape.
2. **A**. Unbound in a container is real. The generation of the preamble by the stated pfSense release was not checked against that release's source. Current PHP move body and expected block agree.
3. **C**. Fresh container name and isolated network bound the port dependency. Cached image, daemon, mount, sysctl and log readiness remain external (C11/C12).
4. **C**. Linux proc and container IPv6 are prerequisites. Endian-sensitive words apply C03.
5. **H/C**. Config files are per-case. The image is shared and persists (C11). Container isolation prevents host DNS listeners.
6. **C**. Container and follower stop on ordinary exits within the guard. Setup gaps and sequential cleanup can strand them (C12).
7. **C**. Parses current PHP literals correctly and compares full set after applying the clause. Missing table command status is C04.
8. **C**. Checkconf output and set mismatches are diagnostic. Scanner discards stderr on per-table failures (C04).

### test_safesearch.py

1. **H**. A/AAAA fixtures make original, target and baked fallback distinct. Separate no-data, missing name, silent and SERVFAIL paths reach the real module. The restart doubles send WAIT then restart, with planted and unplanted branches. Real socket case records both hops' source headers.
2. **H/A**. Cache call recorder preserves the shim's immediate return/ordering and records calls before uninstall. Real Unbound cache internals are assumed for these in-process tests. TargetTroubles emits a simulated SERVFAIL or no reply, neither simulates socket timing. The real SafeSearch Docker cases provide the comparison for CNAME and two negative paths.
3. **H/C**. In-memory cases do not assert independently random chase IDs; they inspect flags and name. Shared upstream TCP/UDP helper can collide in the socket case (C28).
4. **H/C**. No TLS/tool requirement here. Real client uses Linux loopback aliases and default asyncio selector.
5. **H/C**. Per-instance query lists, monkeypatch and shim uninstall restore the exercised state. Shared boot logging remains C34.
6. **H/C**. Direct resolve has no network allocation. Socket test wraps frontend stop and fake upstream exit after setup. Shared helper setup remains C28.
7. **H/C**. Packet construction and expected baked addresses match the fixture CSV. A test named untouched compares parsed objects, which establishes semantic equality.
8. **H/C**. Actual and expected replies/cache calls are displayed. Query list subscript failures in EDNS tests convey only that the expected chase was missing.

### test_proxyv2.py

1. **H**. Fixed IPv4 and IPv6 values exercise independent protocol byte vectors, transport flags, lengths and parse failures.
2. **—**. No stand-in.
3. **H**. Constants and pure computation.
4. **H**. Explicit network byte order and stdlib address parsing.
5. **H**. No shared mutation.
6. **—**. No acquired resources.
7. **H**. Signature, family bytes, network-order address and port examples match the inputs. The first length loop checks its fixture and the last assertion uses production output.
8. **H**. pytest displays compared byte strings; mixed-family error text is checked.

### test_privilege_drop.py

1. **H/C**. Spy executes bind/TLS for real and records identity syscall order; failure stubs isolate the chosen syscall. Root subprocess verifies actual kernel IDs and a created file. Fixture inheritance affects the nobody setup (C06/C08), and the upstream may be live (C32).
2. **H/A**. setgroups/setgid/setuid recorders have the needed no-return/exception behavior; they cannot validate effective identity. The real-process branch covers IDs on Linux if invoked root.
3. **C**. Depends on passwd/NSS, /proc, umask, host ports and watchdog. Fixed nonexistent name is only unlikely to be allocated. Test scripts read a real process banner and socket to establish startup.
4. **C**. Non-root skip coverage and interpreter fallback differ (C05/C08). POSIX subprocess and Linux proc are needed. Capabilities and NSS in root containers are assumed.
5. **C**. Monkeypatch reverts identity functions in the parent and child changes only itself. Temp root setup and host init logging apply C07/C34.
6. **C**. Watchdogs and cleanup after protected startup reap subprocesses. Pre-guard setup and ignored deletion errors apply C07.
7. **H**. Credential field extraction matches Linux proc lines. Test checks all four UID/GID slots and the group list, and separately checks created and provided files.
8. **C**. Banner timeout prints seen lines. Interpreter probes drop stderr and skip the reason for each interpreter failure. Several subprocess cleanup failures can obscure the original error.

### test_no_module.py

1. **H/C**. Real module fixture demonstrates bypass contrast; no-module frontends consume direct callable responses or local sockets. Mode presence is recorded by boot spy and observer path. UDP cap and dead resolver depend on delivery/address assumptions (C17/C32).
2. **H/A**. Fake resolver/transport stand-ins supply responses, recorded headers and silence as requested. Real Unbound integration validates shared paths.
3. **C**. Kernel loopback, timeouts, shared port pairing and subprocess readiness apply C17/C28/C30/C32.
4. **H/C**. Linux loopback source aliases, Python signal handling and required certificate/OpenSSL for DoT. No platform skip here.
5. **H/C**. Fresh fixture contexts and restored monkeypatches; shared boot risks at C34.
6. **H/C**. Normal success/failure closes explicit transports and frontend after entering guards; client creation before the guards can lose cleanup. The process helper reaps after setup (C30).
7. **H**. Lists track forwarding and logs independently. Observe observer file while serving. Reply assertions check byte values or rcode and identity.
8. **H/C**. Prospective startup failure raised from task. Exact stderr and wire mismatches retained by pytest; subprocess shutdown errors are C30.

### test_listen_errors.py

1. **C**. Occupied TCP socket reliably occupies its own pair. The other bindable host and nonlocal IP assumptions give C09/C10. DoT failures supply missing or absent configured reference directly.
2. **H**. Quiet boot calls the live boot and intercepts later logs. No-boot spy fails immediately if called. Bind/listen itself is real.
3. **C**. Port occupancy and nonlocal-bind host settings affect outcome. Readiness future has a timeout and checks the service task.
4. **C**. Relies on loopback aliases, actual Linux bind policy and runtime-strerror. TLS cases require OpenSSL (C33).
5. **H/C**. Monkeypatch restores cwd/stderr/boot. Init still has C34.
6. **H/C**. Occupants are context-managed, subprocess.run reaps on its normal timeout, and _serve stops its task in finally. Partial setup still depends on product cleanup.
7. **H**. Warning expectations are calculated with the same errno-to-message API as production. The all-fail setup verifies ordered warning and exit status.
8. **H**. errno text, per-address warning and startup errors are visible. A new success on the test-only address can appear simply as missing skip warning or timeout.

### test_integration_unbound.py

1. **H/C**. Docker runs Unbound on host loopback against authoritative fixture; PROXYv2 access rules are real. Queries, logs and DNSBL rows establish variants including refused and cached fetch. Timing-based overlap and raw flags are C14/C36.
2. **H/A**. Real Unbound, fake upstream answers. SRV/other unexercised authoritative behavior is assumed. The helper supplies NXDOMAIN SOA, EDE bytes and requested flags for these cases. No implementation parity asserted for arbitrary queries.
3. **C**. Real network, logs, daemon/version/image, timing, port allocation, shared state and synthetic delays apply C11–C14/C28/C31/C32. Unique names prevent usual same-name cache collisions in signature tests.
4. **C**. Host networking, usable local mounts, daemon, prebuilt image or Docker registry and Debian mirrors are required. [Docker host networking](https://docs.docker.com/engine/network/drivers/host/) TLS cases also depend on OpenSSL. CI picks Python 3.11; Unbound minor is not locked.
5. **C**. Mutable fixture state and image persist, with per-test timestamps/log offsets plus unique names limiting normal interference (C11/C13/C34).
6. **C**. Normal run stops frontends and tries container/client/thread cleanup. Startup and sequential cleanup gaps at C12, client setup gaps at C29.
7. **H/C**. Case values and expected log labels match the stated fixture inputs. Concurrent results are associated by explicit list order and strict zip. EDE extractor closing observation and synthetic overlap apply.
8. **C**. Daemon/build failures have stdout and stderr. Log wait displays snapshot. Container exec error, helper thread exception and subprocess shutdown can surface indirectly (C12/C30/C31).

### test_hostile.py

1. **H/C**. Header/codec cases build local vectors and compare response shape. Descriptor test injects OS rejection only at the chosen upstream endpoint. Fake drain sleeps on the server writer only. Empty datagram, timed overlap and stale-TCP states have C15/C17/C18.
2. **H/C**. Injected EMFILE and delayed drain give requested outcomes through the production error-handler paths. Datagram transport and stale-upstream fidelity have C15/C18.
3. **C**. Fixed bounds, scheduler, short upstream deadlines, subprocess environment and kernel event ordering affect cases (C16–C19/C27).
4. **C**. Python 3.11 selector's empty-datagram behavior is verified (C15). Alarm canary requires process signals and plugin import.
5. **H/C**. Fresh wire/collector and patched functions are isolated. Inherited shared boot and alarm are C27/C34.
6. **H/C**. Network helpers close loopback transports in finally after setup, socket writer closure on exchange failures is incomplete, and scripted upstream is outside the guard if listener startup raises. Subprocess.run reaps at its own timeout.
7. **H**. Response IDs, rcodes, RR and allocation counts are consistent with scenarios; forward lambda controls expected data. Hard timing verdict flaws are listed under O3.
8. **C**. The flood collector can await until generic alarm rather than reporting its state. Canary hides stderr, and timing cases just report elapsed values.

### test_frontend_e2e.py

1. **H/C**. Real module sees blocked names, a local control, noAAAA and allowed replies via different callable/transport inputs. Stub module branches produce explicit state changes. RD scenario is C21.
2. **H/A**. Spies call the real callback or deliberately replace its outcome. Fake resolver mirrors the queried fixture shapes, and separately configured real Unbound exercises production forwarding. Arbitrary equivalent packet behavior is assumed.
3. **H/C**. In-memory packet inputs and assertions are fixed. Socket cases use timeouts and port pairing. Boot/stderr can vary by actual logging configuration.
4. **H/C**. Address-mapping vectors are pure stdlib and network test source aliases assume Linux loopback. POSIX process I/O receives the startup logs.
5. **C**. Callback restoration order C20 and real boot C34. Tests explicitly checking stderr use monkeypatch restoration.
6. **H/C**. Frontend and proxy service use finally after setup. Direct TCP writer on error before the explicit close relies on loop/GC, as in other stream scenarios. No resource for packet-only values.
7. **H**. Explicit noncompressed upstream record distinguishes wire relay from encode. Logs, byte comparisons, spy recorder and argument checks fit the exercised paths.
8. **H/C**. pytest reports packet/log differences. Missing singleton logs or callbacks can surface as generic unpack/index errors. A service task failure in ready-only waits is raised at final await, after the readiness wait.

### test_dot.py

1. **H/C**. XML parser cases exercise concrete references, chains and TLS ports. SSL spies delegate to the real loader after recording modes/directories. Wrong-key setup applies C22. OpenSSL 3.0's Unix UI falls back to the open stdin pipe when /dev/tty is unavailable, so the subprocess arrangement can block in the fallback prompt. [OpenSSL Unix console implementation](https://raw.githubusercontent.com/openssl/openssl/openssl-3.0/crypto/ui/ui_openssl.c)
2. **H**. TLS certificate load, protocols and trust are real. Password fallback shim exists only in one unit cleanup case to force known failure handling.
3. **C**. Depends on host OpenSSL and clock, ephemeral ports, temp permissions and subprocess readiness (C30/C32/C33).
4. **C**. Different OpenSSL defaults and policy can change available protocols and prompting behavior.
5. **H/C**. Monkeypatch restores SSLContext/tempfile/cwd/stderr. Boot side effects C34. Parameter mutation closing observation.
6. **H/C**. Production TemporaryDirectory verified after both normal and failing loads. Test fixtures use pytest retention; Popen is reaped in the regular guard. Stream closure has no awaited wait_closed.
7. **H**. XML byte/port comparisons and TLS negotiated-version parsing fit their inputs, subject to O4. The subprocess compares actual plain DNS FORMERR and log text.
8. **H/C**. TLS and wrapper log output are diagnostic. OpenSSL command failure can omit captured diagnostics (C33), and timeout or early signal can hide shutdown output.

### test_dnswire.py

1. **H**. Separate hand-packed data tests parse wire fields and errors; encoder-generated response feeds truncation and roundtrip rows. Headers/counts and target offsets are internally consistent with the cases.
2. **—**. No external double. Record data is constructed directly or using the codec under test for roundtrip/truncation.
3. **H**. Pure fixed values, no time or I/O.
4. **H**. Explicit struct network byte order and standard bytes operations.
5. **H**. Rows create fresh messages and no shared mutations.
6. **—**. No acquired resources.
7. **H**. Prefix range excludes the full wire input. Hand-computed TXT/string and SOA data sizes and record offsets match current fixture; rdata parsing takes the correct declared length in the dedicated overrun row.
8. **H**. Most negative vectors pin a rule-specific WireError message. Several assert only exception type where the intended result is parser rejection.

### test_connection_limits.py

1. **H/C**. Live clients occupy slots using response barriers. Stalled raw connection sends no TLS handshake, standalone timed cases observe EOF and then reuse. Idle-over-cap case has the C24 race.
2. **A**. Watched frontend delegates actual handling and queues termination in finally. Reset writer implements the missing address/close branch. Whether the real Python 3.11 transport returns absent addresses on a pre-handler reset is assumed; the unit object models that branch directly.
3. **C**. Real sockets/TLS and timing fit the core scenarios but can vary under load (C24/C28/C33).
4. **C**. TLS material/setup also applied to plain cases (C26). Exception classes handle resets/TLS errors where documented by the client stack.
5. **H/C**. Timeout constants and logging hooks use monkeypatch. Shared module init effects C34.
6. **C**. C25 for writer, listener and partially acquired set cleanup. Other scenarios close particular writers and stop frontends on protected exits.
7. **H**. Overload counts track completed handlers, cap fixtures set explicit sizes, MemoryBIO produces a client hello, and the traceback helper self-tests text, exc_info and stderr.
8. **H/C**. Most socket waits have watchdog and some named errors. Bare queue gets rely on the outer alarm, and a reset is treated as accepted closure in selected contexts.

### hang_guard.py

1. **C**. Signal handler fails the pure-Python subprocess spin canary. Application exception handling can absorb the same exception (C27).
2. **—**. Real POSIX signal timer.
3. **C**. Alarm and environment/past timer state are process-wide. The single timer expires only once.
4. **C**. Configured Linux runner supports it; depends on main thread, POSIX and valid environment.
5. **C**. Prior handler restored after ordinary invocation; prior armed timer state discarded.
6. **C**. Timer is canceled inside the guard. Arm failure escapes cleanup.
7. **H/C**. Fixed canary duration yields expected message. Numeric setting is not checked for valid positive seconds; signal clashes at C27.
8. **H/C**. Hung calls report seconds if the exception escapes. Swallowing it or failing to arm reports different behavior.

### frontend_helpers.py

1. **H/C**. Query helper builds matching bytes. Fake resolver and both upstream doubles record real receipt. Client exchange helpers bind expected loopback interfaces and frame records. Running process readiness and concurrent scenarios have C14/C30.
2. **A/C**. Fake resolver agrees on fixture answers and request shape. Unbound checks PROXYv2 and ACLs for real while the fake only splits the header. Fake authoritative serves UDP only. The egress spelling/flags asserted with real Unbound are independently tested. Empty test transport distinction C15 applies to the subclass.
3. **C**. I/O and timing depend on ephemerals, thread scheduling, signal readiness and client close (C14/C28–C32).
4. **C**. Standard clients use Linux loopback aliases and POSIX process signals; Docker-backed callers need host networking.
5. **C**. List/dict state is per instance except for the given zone alias; integration shares it (C13).
6. **C**. Transport and child cleanup mostly covered on success and after startup, with setup gaps C28–C31.
7. **H/C**. Fixed PROXY offsets, DNS framing, and strict ordered pairing are consistent with valid supplied inputs; no strict protocol-header validation in the fake. Error cases rely on appropriate stand-ins.
8. **C**. Queries failing asynchronously can become generic timeout or upstream SERVFAIL. Log absence, thread failure and child status paths at C30/C31.

### frontend_constants.py

1. **H**. Fixed fixture INI, CSV and aliases are consumed by the shipped module; LogFeed appends under a lock and yields a copy when required state appears.
2. **H**. LogFeed records log call arguments with analogous order. It does not model filesystem writes; tests substitute it after init and explicitly read the recorded output.
3. **H/C**. Static values are deterministic; log predicate and condition rely on a ten-second clock budget and producer thread.
4. **H**. No independent platform dependencies beyond relative checkout structure and stdlib threading.
5. **H**. Per-instance log state. Data strings/addresses are immutable.
6. **—**. No acquired external resources.
7. **H**. Condition and list append/notification are synchronized; wait returns a snapshot. Fixtures use the correct fields consumed in the code.
8. **H**. Explicit timeout shows accumulated log.

### dot_helpers.py

1. **H/C**. Cert helper creates real localhost SAN variants and config builder sets the requested elements. Port probe only observes TCP availability during its own socket lifetime (C32).
2. **H/A**. XML covers fields actually used by pfsense_dot; entire pfSense config schema assumed. TLS exchange verifies actual certificate and host.
3. **C**. Free-port probe and host certificate/timer behavior C32/C33.
4. **C**. Requires openssl CLI, TLS algorithms and versions supported by Python/OpenSSL on host.
5. **H**. Config data built from local inputs; client contexts and temp files owned by caller.
6. **H/C**. Context closes port probe and process is waited with timeout. Clients close writers after guarded exchange. Certificate files remain under caller's pytest temp path.
7. **H**. Base64 and literal XML inputs are valid for exercised values; port, hostname and two-byte TLS framing match readers.
8. **C**. Tool absence explicit. Tool or network failures often report CalledProcessError/TimeoutError without the causal output (C33).

### conftest.py

1. **H/C**. Creates module symlinks, raw feed, manifest and config; specialized fixtures execute before boot in current calls. Real init consumes them. Actual boot may touch host logging before replacement (C34).
2. **H/A**. Real module runs on the production shim; interception is for logs. Behavioral equivalence of the shim to every Unbound input is assumed outside the tested cases.
3. **H/C**. Function-local fixtures use host cwd/path/logging, worker and cert, with no races in fixture values. Tests also rely on caller's compatible tmp filesystem and permission setup.
4. **C**. Needs symlinks, fixture modules on sys.path, POSIX alarm and OpenSSL for cert. Root/non-root logging path C34.
5. **C**. Monkeypatch/production shutdown restores cwd, stderr and namespace. sys.path insertion persists through the pytest process; no other suite currently identified importing these proxy module names. Shared registry restoration ordering C20.
6. **C**. Ordinary finally stops workers; boot happens before guard and monkeypatching log happens before the try. Temp files are pytest-managed; host logging effects unowned by fixture (C34).
7. **H**. Specialized fixture order matches their test calls. Manifest keys and input strings match consumed names.
8. **H/C**. Boot exception is propagated. Some helper failures show fixture exception rather than the underlying asynchronous or log failure.

### Product-code counterparts read, in reverse order

- `unbound_shim.py` injects builtins and restores import state, implements the callback registry, callback delivery, query and DNS message structures used by the fixtures. Cleanup order explains C02/C20/C35.
- `proxyv2.py` builds standard network-order vectors and rejects mixed families. Real comparator is the byte vectors, plus Unbound's accepted traffic.
- `pfsense_dot.py` reads the exact fixture XML keys, sets minimum TLS 1.2, creates files with explicit 0600 under TemporaryDirectory, and supplies the real passphrase callback.
- `pfb_upstream_observer.py` creates the socket before registering the callback and reads only the qstate and raw DNS response fields supplied in the fixture.
- `pfb_dns_proxy.py` owns the listener, upstream deadlines, callback dispatch, boot/shutdown, cap counters and service-ready sequence against which the helpers were checked.
- `dnswire.py` consumes network-order vectors in declared order, parses compressed names and expands structured rdata, providing the counterpart for hard-coded packet values and roundtrip fixtures.

### Test configuration and other-side files

- `.github/workflows/test.yml:98` derives the supported Python axis, selects Ubuntu, installs PHP/archive dependencies, and runs pytest with JUnit. The skip check runs on the resulting report.
- `pyproject.toml:100` collects `tests`, ignores smoke, and enables `-n auto`. Per-worker shared state drives C02/C13/C20.
- `tests/skip-allowlist.txt:79` and `scripts/check_skip_allowlist.py:90` explain C05. Existing privilege entries permit exact skips for the module-mode function.
- `tests/conftest.py:12` injects the stub, imports a separate earlier module instance and resets that instance. `stubs/python/unboundmodule.py` supplies reference values and callback stand-ins. They do not reset the proxy shim registry.
- Shipped `pfb_unbound.py:1526`, its logging around 1600 and 3470, upstream block callback near 3835, and deinit near 3948 explain the fixture's real initialization and cleanup. The DNSBL, SafeSearch and group-policy loaders consume these fixtures' config files.
- `pfblockerng.inc:12488` emits the block pinned by `tests/php/DnsProxyResolverMoveTest.php:26`, which is what the clause-shape test reads. The port check is a socket assertion against real Unbound, while the correctness of the pfSense-generated preamble remains assumed.

### Symbol ledger

Each row inherits O1–O8 and their reasons from the file's entry. A candidate ID identifies the more specific obligation exceptions for that row or its setup. Calls summarize the concrete situation and immediate dependency surface. Production counterparts and ownership are recorded above.


#### test_upstream_observer.py

- L32 `OBSERVER` — file verdict applies.
- L33 `T` — operations `TypeVar`.
- L35 `NXDOMAIN_RECURSIVE` — file verdict applies.
- L36 `EDE15_BLOCKED` — file verdict applies.
- L37 `CLIENT` — file verdict applies.
- L38 `MODULE_EVENT_REPLY` — file verdict applies.
- L42 `Observer` — file verdict applies.
- L48 `observer` — operations `importlib.util.spec_from_file_location`, `importlib.util.module_from_spec`, `spec.loader.exec_module`, `setattr`, `Observer`, `sock.close` · see C02. The shipped script loaded the way pythonmod loads it: its names are in scope before its code runs. Registration goes to a dict of its own: in the proxy process shim.callbacks belon
- L60 `observer.register` — see C02.
- L72 `_upstream_response` — operations `shim.module_qstate`, `shim.query_info`, `shim.EdnsOpt`, `shim.DnsMsg`. The two arguments pythonmod gives inplace_cb_query_response: the qstate (with the upstream's EDNS options) and the raw response.
- L86 `_listen` — operations `socket.socket`, `receiver.bind`, `receiver.settimeout` · see C01.
- L96 `test_the_observer_registers_the_upstream_response_callback_and_nothing_else` — inputs independent observer module · operations `observer.module.init_standard`, `shim.module_env` · see C02, C20.
- L102 `test_the_observer_sends_the_raw_upstream_facts_in_one_datagram` — inputs independent observer module, pytest temp files, pytest restores patches · operations `monkeypatch.chdir`, `observer.module.init_standard`, `shim.module_env`, `_listen`, `_upstream_response`, `json.loads`, `receiver.recv` · see C01.
- L123 `test_resolution_goes_on_when_the_proxy_is_not_listening` — inputs independent observer module, pytest temp files, pytest restores patches, TCP/DoT fixture · operations `pytest.mark.parametrize`, `monkeypatch.chdir`, `observer.module.init_standard`, `shim.module_env`, `socket.socket`, `gone.bind`, `_upstream_response`.
- L134 `test_a_response_the_observer_cannot_describe_resolves_on_and_says_so` — inputs independent observer module, pytest restores patches · operations `monkeypatch.setattr`, `observer.module.init_standard`, `_upstream_response`, `shim.module_env`.
- L157 `test_the_observer_is_a_pass_through_in_unbounds_module_chain` — inputs independent observer module · operations `pytest.mark.parametrize`, `_upstream_response`, `observer.module.operate`.
- L165 `test_the_observer_and_the_proxy_agree_on_the_socket_name` — inputs independent observer module.
- L172 `_report` — operations `encode`, `json.dumps`, `hex`.
- L183 `_frontend` — inputs boot/cwd/shim/LogFeed · operations `pfb_dns_proxy.Frontend` · see C34.
- L187 `_upstream_blocks` — inputs boot/cwd/shim/LogFeed · operations `csv.reader`, `name.endswith` · see C34.
- L192 `test_a_reported_upstream_block_is_logged_as_the_module_logs_one` — inputs boot + forwarding INI · operations `relay_upstream_response`, `_upstream_blocks`, `_report`, `_frontend` · see C34.
- L209 `test_a_report_of_an_ordinary_response_logs_nothing` — inputs boot + forwarding INI · operations `_frontend`, `frontend.relay_upstream_response`, `_report`, `_upstream_blocks` · see C34.
- L216 `test_a_reported_block_is_not_logged_while_the_resolver_is_not_forwarding` — inputs boot/cwd/shim/LogFeed · operations `relay_upstream_response`, `_report`, `_upstream_blocks`, `_frontend` · see C34. The module's own gate decides, as it does inside Unbound: without forwarding there is no upstream to blame.
- L222 `test_a_report_without_a_client_is_logged_against_the_resolver` — inputs boot + forwarding INI · operations `relay_upstream_response`, `_report`, `_frontend`, `_upstream_blocks` · see C34.
- L227 `_block_option_of_hex_size` — operations `hex`. The EDE15 block option padded (extra text) to exactly `digits` hex digits, so an over-cap report is one the proxy would log if it did not refuse it.
- L233 `_block_with_options` — operations `_report`, `hex`. A report of an upstream block carrying `count` options in all: the block, then unrelated ones.
- L238 `MALFORMED` — operations `_report`, `_block_with_options`, `_block_option_of_hex_size`.
- L269 `test_a_malformed_report_is_dropped_and_the_next_good_one_is_still_logged` — inputs boot + forwarding INI · operations `pytest.mark.parametrize`, `_frontend`, `frontend.relay_upstream_response`, `MALFORMED.values`, `_upstream_blocks`, `_report`, `MALFORMED.keys` · see C34.
- L287 `test_a_report_exactly_at_a_size_cap_is_still_logged` — inputs boot + forwarding INI · operations `pytest.mark.parametrize`, `relay_upstream_response`, `_block_with_options`, `_report`, `_frontend`, `_upstream_blocks`, `_block_option_of_hex_size` · see C34. The caps refuse only what is over them; a report at the limit is a genuine block.
- L293 `test_malformed_reports_are_warned_about_once_not_once_each` — inputs boot + forwarding INI, fd capture · operations `_frontend`, `frontend.relay_upstream_response`, `err.splitlines`, `capfd.readouterr` · see C34.
- L303 `_row_logged` — inputs boot/cwd/shim/LogFeed · operations `_upstream_blocks`, `asyncio.to_thread` · see C34. The upstream-block rows once one for `name` is in the log (the datagram arrives on the event loop).
- L309 `test_what_the_observer_sends_over_the_socket_is_logged_by_the_proxy` — inputs boot + forwarding INI, independent observer module · operations `asyncio.run`, `_frontend`, `scenario`, `frontend.serve_observer`, `observer.module.init_standard`, `_upstream_response`, `shim.module_env` · see C34. The two ends together, as they meet in production: one directory, a relative socket name, a real datagram.
- L312 `test_what_the_observer_sends_over_the_socket_is_logged_by_the_proxy.scenario` — operations `_frontend`, `frontend.serve_observer`, `observer.module.init_standard`, `_upstream_response`, `shim.module_env`, `_row_logged`, `frontend.stop`.
- L327 `test_the_socket_is_private_to_its_owner_and_gone_when_the_proxy_stops` — inputs pytest temp files, boot + forwarding INI · operations `_frontend`, `asyncio.run`, `path.exists`, `frontend.serve_observer`, `stat.S_ISSOCK`, `stat.S_IMODE`, `scenario` · see C01, C34.
- L330 `test_the_socket_is_private_to_its_owner_and_gone_when_the_proxy_stops.scenario` — operations `_frontend`, `frontend.serve_observer`, `stat.S_ISSOCK`, `stat.S_IMODE`, `frontend.stop`, `path.stat` · see C01.
- L343 `test_a_stale_socket_file_from_a_previous_proxy_is_replaced` — inputs pytest temp files, boot + forwarding INI · operations `socket.socket`, `previous.bind`, `_frontend`, `frontend.serve_observer`, `sender.sendto`, `_row_logged`, `frontend.stop` · see C01, C34.
- L348 `test_a_stale_socket_file_from_a_previous_proxy_is_replaced.scenario` — operations `_frontend`, `frontend.serve_observer`, `socket.socket`, `sender.sendto`, `_row_logged`, `frontend.stop`, `_report` · see C01.
- L361 `test_a_file_that_is_not_a_socket_is_never_removed` — inputs pytest temp files, boot + forwarding INI · operations `path.write_text`, `pytest.raises`, `asyncio.run`, `path.read_text`, `serve_observer`, `scenario`, `_frontend` · see C01, C34.
- L365 `test_a_file_that_is_not_a_socket_is_never_removed.scenario` — operations `serve_observer`, `_frontend` · see C01.
- L377 `quiet_boot` — inputs temporary module/config/feed, pytest restores patches · operations `monkeypatch.chdir`, `monkeypatch.setattr`, `real_boot` · see C34. The real module, booted from `module_dir` without its /var/log files.
- L381 `quiet_boot.boot_without_log_files` — operations `real_boot`, `monkeypatch.setattr` · see C34.
- L391 `_serving` — inputs temporary module/config/feed · operations `pfb_dns_proxy.parse_args`, `asyncio.run`, `asyncio.Event`, `create_future`, `asyncio.create_task`, `scenario`, `pfb_dns_proxy.serve` · see C34. Run serve() on an ephemeral loopback port with `module_dir` as the module dir; `during` runs once it is ready.
- L397 `_serving.scenario` — operations `asyncio.Event`, `create_future`, `asyncio.create_task`, `pfb_dns_proxy.serve`, `task.done`, `stop.set`, `asyncio.get_running_loop` · see C34.
- L415 `test_the_proxy_listens_for_the_observer_in_the_module_dir_while_it_serves` — inputs temporary module/config/feed, boot spy · operations `stat.S_ISSOCK`, `_serving`, `exists`, `stat` · see C34.
- L418 `test_the_proxy_listens_for_the_observer_in_the_module_dir_while_it_serves.during` — operations `stat.S_ISSOCK`, `stat` · see C34.
- L425 `test_dns_is_served_without_upstream_block_logging_when_the_socket_cannot_be_made` — inputs temporary module/config/feed, boot spy, fd capture · operations `write_text`, `read_text`, `_serving`, `capfd.readouterr`, `udp_exchange`, `build_query`, `dnswire.parse` · see C34.
- L430 `test_dns_is_served_without_upstream_block_logging_when_the_socket_cannot_be_made.during` — operations `udp_exchange`, `build_query`, `dnswire.parse` · see C34.

#### test_unbound_shim.py

- L20 `PFB_UNBOUND` — file verdict applies.
- L21 `STUB` — file verdict applies.
- L24 `_names_pfb_unbound_expects_injected` — operations `AssertionError`, `ast.parse`, `PFB_UNBOUND.read_text`. The `if TYPE_CHECKING: from unboundmodule import (...)` block: pythonmod's injected names.
- L34 `_load_stub` — operations `importlib.util.spec_from_file_location`, `importlib.util.module_from_spec`, `spec.loader.exec_module`.
- L43 `_clean_registry` — operations `pytest.fixture`, `shim.callbacks.clear` · see C02, C20.
- L49 `_qstate` — operations `shim.module_qstate`, `shim.query_info`.
- L56 `test_every_name_pfb_unbound_expects_is_provided` — operations `_names_pfb_unbound_expects_injected`, `hasattr`.
- L62 `test_constants_carry_the_values_of_the_repo_stub` — operations `_load_stub`, `_names_pfb_unbound_expects_injected`.
- L72 `test_log_functions_write_to_the_real_stderr` — inputs pytest restores patches · operations `io.StringIO`, `monkeypatch.setattr`, `shim.log_info`, `shim.log_warn`, `shim.log_err`, `splitlines`, `captured.getvalue`.
- L84 `test_register_inplace_callbacks_store_the_callable_per_kind` — operations `shim.module_env`, `shim.register_inplace_cb_reply`, `shim.register_inplace_cb_reply_cache`, `shim.register_inplace_cb_reply_local`, `shim.register_inplace_cb_reply_servfail`, `shim.register_inplace_cb_query_response`.
- L85 `test_register_inplace_callbacks_store_the_callable_per_kind.callback` — file verdict applies.
- L106 `_retained` — operations `items`, `vars`. Sizes of every container the shim module holds, so growth shows whatever it was stored in.
- L111 `test_the_cache_calls_are_no_ops_that_remember_nothing` — operations `_qstate`, `_retained`, `shim.storeQueryInCache`, `shim.invalidateQueryInCache`. The proxy runs for weeks and the SafeSearch pass calls both for every query: neither may keep a record.
- L123 `test_reply_callback_gets_the_client_address_in_repinfo` — operations `shim.register_inplace_cb_reply`, `_qstate`, `shim.fire_reply_callback`, `seen.update`, `shim.module_env`.
- L126 `test_reply_callback_gets_the_client_address_in_repinfo.callback` — operations `seen.update`.
- L139 `test_a_raising_reply_callback_is_logged_not_propagated` — inputs pytest restores patches · operations `io.StringIO`, `monkeypatch.setattr`, `shim.register_inplace_cb_reply`, `shim.fire_reply_callback`, `RuntimeError`, `shim.module_env`, `_qstate`.
- L143 `test_a_raising_reply_callback_is_logged_not_propagated.boom` — operations `RuntimeError`.
- L151 `test_firing_a_kind_nobody_registered_is_a_no_op` — operations `shim.fire_reply_callback`, `_qstate`.
- L155 `test_query_response_callback_gets_the_qstate_and_the_response_as_pythonmod_passes_them` — operations `shim.register_inplace_cb_query_response`, `_qstate`, `shim.fire_query_response`, `seen.update`, `shim.module_env`.
- L158 `test_query_response_callback_gets_the_qstate_and_the_response_as_pythonmod_passes_them.callback` — operations `seen.update`.
- L168 `test_a_raising_query_response_callback_is_logged_not_propagated` — inputs pytest restores patches · operations `io.StringIO`, `monkeypatch.setattr`, `shim.register_inplace_cb_query_response`, `shim.fire_query_response`, `RuntimeError`, `shim.module_env`, `_qstate`.
- L172 `test_a_raising_query_response_callback_is_logged_not_propagated.boom` — operations `RuntimeError`.
- L180 `test_firing_query_response_with_nobody_registered_is_a_no_op` — operations `shim.fire_query_response`, `_qstate`.
- L184 `test_an_edns_option_reads_as_pythonmod_shows_it_to_the_module` — operations `_qstate`, `shim.EdnsOpt`. pfb_unbound._upstream_edns_opts() reads `.code` and `.data` from each of qstate.edns_opts_back_in_iter.
- L194 `test_query_info_exposes_what_the_module_reads` — operations `shim.query_info`.
- L203 `test_qstate_exposes_client_address_through_the_mesh_reply_list` — operations `_qstate`.
- L210 `test_qstate_starts_unfinished_and_ext_state_is_indexable_per_module` — operations `_qstate`.
- L222 `test_dnsmessage_builds_rrsets_in_unbounds_rr_data_layout` — operations `_qstate`, `shim.DNSMessage`, `msg.answer.append`, `msg.set_return_msg`.
- L238 `test_rrsets_past_the_end_read_as_none_like_the_swig_wrapper` — operations `_qstate`, `shim.DNSMessage`, `msg.authority.append`, `msg.set_return_msg`.
- L249 `test_dnsmessage_with_an_unencodable_rr_fails_without_touching_return_msg` — operations `_qstate`, `shim.DNSMessage`, `msg.answer.append`, `msg.set_return_msg`.
- L257 `test_dnsmessage_aa_flag_marks_the_reply_authoritative` — operations `_qstate`, `shim.DNSMessage`, `msg.answer.append`, `msg.set_return_msg`.
- L265 `test_upstream_reply_becomes_return_msg_with_uncompressed_cname_rdata` — operations `dnswire.Message`, `shim.DnsMsg.from_message`, `dnswire.parse`, `dnswire.Question`, `dnswire.encode`, `dnswire.rr_from_text`, `dnswire.make_opt`.
- L288 `test_upstream_edns_is_removed_from_the_message_like_createresponse_does` — operations `dnswire.Message`, `shim.DnsMsg.from_message`, `dnswire.Question`, `dnswire.make_opt`.
- L294 `test_rrsig_is_attached_to_the_rrset_it_covers` — operations `dnswire.RR`, `dnswire.rr_from_text`, `dnswire.Message`, `shim.DnsMsg.from_message`, `struct.pack`, `dnswire.Question`, `dnswire.parse`.
- L306 `test_replacement_message_keeps_the_sections_the_proxy_will_encode` — operations `_qstate`, `shim.DNSMessage`, `msg.answer.append`, `msg.set_return_msg`.
- L318 `test_install_injects_names_before_import_and_uninstall_restores` — inputs pytest temp files, pytest restores patches · operations `write_text`, `monkeypatch.chdir`, `monkeypatch.setattr`, `monkeypatch.delattr`, `shim.install`, `shim.uninstall`, `hasattr`.
- L346 `test_install_failure_leaves_nothing_behind` — inputs pytest temp files, pytest restores patches · operations `write_text`, `monkeypatch.chdir`, `monkeypatch.delattr`, `monkeypatch.setattr`, `pytest.raises`, `shim.install`, `hasattr` · see C35.

#### test_unbound_clause_shape.py

- L22 `REPO` — operations `resolve`.
- L23 `MOVE_TEST` — file verdict applies.
- L26 `PREAMBLE` — file verdict applies.
- L46 `LOOPBACK_V4` — see C03.
- L47 `LOOPBACK_V6` — see C03.
- L48 `LISTEN` — see C03.
- L51 `_our_clause` — operations `MOVE_TEST.read_text`, `re.search`, `re.findall`, `declaration.group`, `join`, `ast.literal_eval`. The clause the move writes with no IPv6 grant, as pinned by DnsProxyResolverMoveTest::BLOCK (never a copy).
- L61 `_sockets` — operations `_docker`, `text.splitlines`, `line.split`, `partition`, `found.add` · see C03, C04. (tcp|udp, address, port) of every LISTENing tcp / bound udp socket on a loopback address, from /proc/net.
- L80 `_unbound` — operations `_docker`, `LogTail`, `pytest.fail`, `tail.wait_for`, `tail.close`, `probe.stderr.strip`, `uuid.uuid4` · see C11, C12. A running Unbound on `conf_dir`/unbound.conf in its own network namespace; yields the container name.
- L108 `_conf_dir` — inputs pytest temp files · operations `write_text`.
- L113 `test_clause_text_is_the_one_the_php_move_pins` — operations `_our_clause`, `clause.startswith`, `clause.endswith`.
- L119 `test_without_our_clause_unbound_holds_loopback_53` — inputs pytest temp files · operations `_unbound`, `_sockets`, `_conf_dir` · see C03, C04, C11, C12. The premise: pfSense's own preamble puts Unbound on loopback 53, the port the proxy needs for the firewall.
- L128 `test_with_our_clause_unbound_holds_only_loopback_5353_and_5354` — inputs pytest temp files · operations `_unbound`, `_sockets`, `_conf_dir`, `_our_clause` · see C03, C04, C11, C12. Our clause moves Unbound to 5354 and adds the PROXYv2 port 5353; loopback 53 is left free for the proxy.

#### test_safesearch.py

- L32 `CLIENT` — file verdict applies.
- L33 `DUCK` — file verdict applies.
- L34 `TARGET` — file verdict applies.
- L35 `VIP4` — operations `DNSBL_IPV4.split`.
- L36 `CNAME_TO_TARGET` — operations `dnswire.encode_name`.
- L37 `TARGET_A` — file verdict applies.
- L38 `TARGET_AAAA` — operations `ipaddress.IPv6Address`.
- L39 `ZONE` — file verdict applies.
- L64 `TargetTroubles` — operations `answer`, `dnswire.parse`, `self.answer`, `dnswire.encode`, `self.queries.append`, `dnswire.Message`. FakeUnbound whose chase of one target ends in SERVFAIL or in silence, as a broken upstream would.
- L67 `TargetTroubles.answer` — operations `answer`, `dnswire.parse`, `dnswire.encode`, `dnswire.Message`.
- L74 `TargetTroubles.__call__` — operations `self.answer`, `self.queries.append`, `dnswire.parse`.
- L82 `cache_calls` — inputs boot + SafeSearch CSV · operations `calls.append` · see C34. What the module asked Unbound's message cache to store or drop, in order. The shim's own calls are no-ops, so the names the module looks up in builtins are swapped for recorders; u
- L88 `cache_calls.store` — operations `calls.append`.
- L92 `cache_calls.invalidate` — operations `calls.append`.
- L100 `_resolve` — inputs boot/cwd/shim/LogFeed · operations `pfb_dns_proxy.Frontend`, `dnswire.parse`, `asyncio.run`, `frontend.resolve` · see C34.
- L105 `_answers` — file verdict applies.
- L109 `_asked` — inputs shared fake or Docker Unbound · operations `dnswire.parse`.
- L119 `test_cname_is_chased_and_the_client_gets_the_cname_plus_the_targets_address` — inputs boot + SafeSearch CSV, builtins cache call recorder · operations `pytest.mark.parametrize`, `FakeUnbound`, `_resolve`, `build_query`, `_answers`, `_asked` · see C34.
- L136 `test_the_www_variant_of_a_safesearch_name_is_redirected_too` — inputs boot + SafeSearch CSV · operations `_resolve`, `build_query`, `FakeUnbound`, `_answers`, `dnswire.encode_name` · see C34.
- L144 `test_the_first_upstream_query_is_the_clients_own_bytes_and_the_chase_is_a_fresh_recursive_one` — inputs boot + SafeSearch CSV · operations `FakeUnbound`, `build_query`, `_resolve`, `dnswire.parse` · see C34.
- L157 `test_the_chase_has_no_edns_when_the_client_has_none` — inputs boot + SafeSearch CSV · operations `FakeUnbound`, `_resolve`, `build_query`, `dnswire.parse` · see C34.
- L163 `_dnssec_ok_bits` — operations `bool`, `dnswire.parse`. The DNSSEC-OK bit of each OPT record in the wire message: [] without EDNS, one entry with it.
- L173 `test_the_chase_carries_the_clients_dnssec_ok_bit_or_no_opt_at_all` — inputs boot + SafeSearch CSV · operations `pytest.mark.parametrize`, `FakeUnbound`, `_resolve`, `build_query`, `_dnssec_ok_bits` · see C34.
- L182 `test_other_query_types_for_a_safesearch_name_are_relayed_untouched` — inputs boot + SafeSearch CSV · operations `FakeUnbound`, `build_query`, `_resolve`, `dnswire.parse`, `_asked`, `answer` · see C34.
- L190 `test_a_target_the_dnsbl_blocks_gets_the_block_answer_for_the_safesearch_name` — inputs boot + SafeSearch CSV · operations `_resolve`, `build_query`, `FakeUnbound`, `_answers` · see C34. The module's CNAME validation runs on the chased message, as it does behind the real iterator.
- L200 `test_a_chase_without_an_address_gets_the_baked_address` — inputs boot + SafeSearch CSV · operations `pytest.mark.parametrize`, `TargetTroubles`, `_resolve`, `build_query`, `_answers`, `_asked`, `ipaddress.IPv4Address` · see C34.
- L213 `test_aaaa_without_an_address_gets_the_baked_v6` — inputs boot + SafeSearch CSV · operations `_resolve`, `build_query`, `FakeUnbound`, `_answers`, `ipaddress.IPv6Address` · see C34.
- L218 `test_no_chased_address_and_no_baked_address_leaves_the_client_the_lone_cname` — inputs boot + SafeSearch CSV · operations `_resolve`, `build_query`, `FakeUnbound`, `_answers`, `dnswire.encode_name` · see C34. The module declines (no baked address for the type) and finishes with what the chase gave it: the CNAME.
- L230 `test_a_module_that_keeps_asking_for_restarts_gets_one_chase_then_servfail` — inputs boot + SafeSearch CSV, pytest restores patches · operations `monkeypatch.setattr`, `FakeUnbound`, `shim.DNSMessage`, `planted.answer.append`, `planted.set_return_msg`, `_asked`, `_resolve` · see C34.
- L233 `test_a_module_that_keeps_asking_for_restarts_gets_one_chase_then_servfail.restart_forever` — operations `shim.DNSMessage`, `planted.answer.append`, `planted.set_return_msg`.
- L250 `test_a_restart_with_nothing_planted_is_servfail_without_a_chase` — inputs boot + SafeSearch CSV, pytest restores patches · operations `pytest.mark.parametrize`, `monkeypatch.setattr`, `FakeUnbound`, `_asked`, `_resolve`, `build_query` · see C34.
- L253 `test_a_restart_with_nothing_planted_is_servfail_without_a_chase.restart` — file verdict applies.
- L266 `test_the_chase_reaches_unbound_behind_the_same_proxyv2_header_as_the_clients_query` — inputs boot + SafeSearch CSV · operations `asyncio.run`, `proxyv2.header`, `FakeUnbound`, `scenario`, `FakeProxyUpstream`, `pfb_dns_proxy.Frontend`, `_answers` · see C28, C34.
- L267 `test_the_chase_reaches_unbound_behind_the_same_proxyv2_header_as_the_clients_query.scenario` — operations `FakeUnbound`, `FakeProxyUpstream`, `pfb_dns_proxy.Frontend`, `serve_plain`, `upstream.headers.clear`, `udp_exchange`, `tcp_exchange` · see C28.

#### test_proxyv2.py

- L8 `SIGNATURE` — operations `bytes.fromhex`.
- L11 `IPV4_UDP` — operations `bytes.fromhex`.
- L12 `IPV4_TCP` — operations `bytes.fromhex`.
- L13 `IPV6_UDP` — operations `bytes.fromhex`.
- L14 `IPV6_TCP` — operations `bytes.fromhex`.
- L17 `test_signature_constant` — file verdict applies.
- L21 `test_ipv4_udp` — operations `proxyv2.header`.
- L25 `test_ipv4_tcp` — operations `proxyv2.header`.
- L29 `test_ipv6_udp` — operations `proxyv2.header`.
- L33 `test_ipv6_tcp` — operations `proxyv2.header`.
- L37 `test_length_field_counts_everything_after_the_fixed_16_bytes` — operations `int.from_bytes`, `proxyv2.header`.
- L43 `test_mixed_address_families_are_rejected` — operations `pytest.raises`, `proxyv2.header`.
- L48 `test_non_address_host_is_rejected` — operations `pytest.raises`, `proxyv2.header`.

#### test_privilege_drop.py

- L33 `NO_SUCH_USER` — see C05.
- L34 `NEEDS_ROOT` — operations `pytest.mark.skipif`, `os.geteuid` · see C05.
- L39 `test_user_defaults_to_no_drop` — operations `pfb_dns_proxy.parse_args`.
- L48 `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one` — inputs temporary module/config/feed, pytest temp files, OpenSSL cert, pytest restores patches · operations `pytest.mark.parametrize`, `pwd.getpwnam`, `cert_element`, `config.write_text`, `monkeypatch.chdir`, `monkeypatch.setattr`, `asyncio.run` · see C32, C33, C34.
- L62 `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.spy` — operations `events.append`, `real` · see C32, C33, C34.
- L63 `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.spy.wrapper` — operations `events.append`, `real` · see C32, C33, C34.
- L69 `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.record` — operations `events.append` · see C32, C33, C34.
- L74 `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.boot_without_log_files` — operations `events.append`, `real_boot`, `monkeypatch.setattr` · see C32, C33, C34.
- L89 `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.scenario` — operations `FakeProxyUpstream`, `pfb_dns_proxy.parse_args`, `asyncio.Event`, `create_future`, `asyncio.create_task`, `FakeUnbound`, `pfb_dns_proxy.serve` · see C32, C33, C34.
- L121 `test_an_unknown_or_empty_user_exits_1_before_anything_is_bound` — inputs pytest restores patches, stdio capture · operations `pytest.mark.parametrize`, `monkeypatch.setattr`, `pfb_dns_proxy.main`, `pytest.fail`, `capsys.readouterr`.
- L131 `test_an_unknown_or_empty_user_makes_the_real_process_exit_1` — inputs pytest temp files · operations `pytest.mark.parametrize`, `subprocess.run`.
- L144 `test_a_drop_the_os_refuses_exits_1_with_a_message_before_the_module_boots` — inputs pytest restores patches, stdio capture · operations `pytest.mark.parametrize`, `monkeypatch.setattr`, `PermissionError`, `pfb_dns_proxy.main`, `capsys.readouterr`, `pytest.fail`.
- L147 `test_a_drop_the_os_refuses_exits_1_with_a_message_before_the_module_boots.refuse` — operations `PermissionError`.
- L161 `_interpreter_for` — operations `dict.fromkeys`, `filter`, `pytest.fail`, `subprocess.run`, `shutil.which` · see C08. An interpreter `user` can execute and import the standard library with (the module boots after the drop).
- L180 `_module_dir_for_any_user` — operations `directory.chmod`, `mkdir`, `write_text`, `json.dumps`, `tempfile.mkdtemp`, `shutil.copyfile`, `chmod` · see C06, C07. A 0777 module dir (the user the proxy drops to must write into it) with copies of the shipped modules in it.
- L196 `_status_ids` — operations `splitlines`, `line.partition`, `read_text`, `value.split`. The Uid, Gid and Groups lines of /proc/PID/status as integers.
- L208 `test_the_real_process_serves_as_the_named_user_and_its_files_belong_to_that_user` — operations `pytest.mark.parametrize`, `pwd.getpwnam`, `_interpreter_for`, `_module_dir_for_any_user`, `subprocess.Popen`, `threading.Timer`, `watchdog.start` · see C06, C07, C08, C32, C34.
- L256 `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir` — inputs pytest temp files · operations `pytest.mark.parametrize`, `pwd.getpwnam`, `running_proxy`, `dnswire.parse`, `_status_ids`, `free_port`, `_interpreter_for` · see C05, C08, C30, C32.

#### test_no_module.py

- L37 `CLIENT` — file verdict applies.
- L38 `VIP4` — operations `DNSBL_IPV4.split`.
- L39 `BLOCKED_ADDRESS` — file verdict applies.
- L40 `ZONE` — file verdict applies.
- L46 `MODULE_ANSWERED` — operations `pytest.param`, `build_query`.
- L53 `_resolve` — operations `pfb_dns_proxy.Frontend`, `asyncio.run`, `frontend.resolve`.
- L58 `_framed` — operations `struct.pack`.
- L62 `_Collector` — operations `self.replies.append`.
- L63 `_Collector.__init__` — file verdict applies.
- L66 `_Collector.datagram_received` — operations `self.replies.append`.
- L74 `test_a_query_the_module_would_answer_itself_goes_to_unbound_untouched_without_a_module` — inputs boot/cwd/shim/LogFeed · operations `pytest.mark.parametrize`, `FakeUnbound`, `_resolve`, `seen.append` · see C34.
- L84 `test_a_query_the_module_would_answer_itself_goes_to_unbound_untouched_without_a_module.forward` — operations `seen.append`.
- L93 `test_unbound_not_answering_is_a_servfail_for_the_query_with_one_warning_naming_it` — inputs fd capture · operations `build_query`, `dnswire.parse`, `_resolve`, `capfd.readouterr`.
- L96 `test_unbound_not_answering_is_a_servfail_for_the_query_with_one_warning_naming_it.silent` — file verdict applies.
- L105 `test_a_query_without_a_question_gets_formerr_and_never_reaches_unbound` — operations `FakeUnbound`, `struct.pack`, `dnswire.parse`, `_resolve`.
- L113 `test_a_response_packet_is_dropped_and_never_reaches_unbound` — operations `FakeUnbound`, `answer`, `build_query`, `_resolve`.
- L123 `test_udp_and_tcp_forward_a_listed_name_with_the_real_client_in_the_proxyv2_header` — operations `build_query`, `asyncio.run`, `answer`, `scenario`, `FakeProxyUpstream`, `pfb_dns_proxy.Frontend`, `FakeUnbound` · see C28.
- L126 `test_udp_and_tcp_forward_a_listed_name_with_the_real_client_in_the_proxyv2_header.scenario` — operations `FakeProxyUpstream`, `pfb_dns_proxy.Frontend`, `FakeUnbound`, `serve_plain`, `SimpleNamespace`, `udp_exchange`, `tcp_exchange` · see C28.
- L150 `test_dot_forwards_a_listed_name_with_the_tls_client_in_the_proxyv2_header` — inputs pytest temp files, OpenSSL cert · operations `trust.write_bytes`, `pfsense_dot.server_context`, `build_query`, `asyncio.run`, `pfsense_dot.DotSettings`, `scenario`, `answer` · see C28, C33.
- L159 `test_dot_forwards_a_listed_name_with_the_tls_client_in_the_proxyv2_header.scenario` — operations `FakeProxyUpstream`, `pfb_dns_proxy.Frontend`, `FakeUnbound`, `serve_dot`, `dot_exchange`, `frontend.stop` · see C28.
- L175 `test_tcp_clients_over_the_cap_are_closed_unread_without_a_module` — operations `asyncio.run`, `FakeProxyUpstream`, `pfb_dns_proxy.Frontend`, `scenario`, `FakeUnbound`, `serve_plain`, `asyncio.open_connection` · see C28.
- L176 `test_tcp_clients_over_the_cap_are_closed_unread_without_a_module.scenario` — operations `FakeProxyUpstream`, `pfb_dns_proxy.Frontend`, `FakeUnbound`, `serve_plain`, `asyncio.open_connection`, `writer.write`, `writer.close` · see C28.
- L200 `test_udp_queries_over_the_in_flight_cap_are_dropped_without_a_module` — inputs pytest restores patches · operations `asyncio.Event`, `monkeypatch.setattr`, `asyncio.run`, `FakeProxyUpstream`, `pfb_dns_proxy.Frontend`, `_Collector`, `scenario` · see C17, C28.
- L201 `test_udp_queries_over_the_in_flight_cap_are_dropped_without_a_module.scenario` — operations `asyncio.Event`, `monkeypatch.setattr`, `FakeProxyUpstream`, `pfb_dns_proxy.Frontend`, `_Collector`, `dropped.set`, `FakeUnbound` · see C17, C28.
- L226 `test_no_module_is_off_unless_asked_for` — operations `pfb_dns_proxy.parse_args`.
- L232 `boots` — inputs temporary module/config/feed, pytest restores patches · operations `monkeypatch.chdir`, `monkeypatch.setattr`, `booted_from.append`, `real_boot` · see C28, C34. The real module boots from `module_dir` without its /var/log files; the list holds every directory booted.
- L237 `boots.boot_without_log_files` — operations `booted_from.append`, `real_boot`, `monkeypatch.setattr` · see C28, C34.
- L249 `_serve_and_ask` — operations `asyncio.run`, `scenario`, `FakeProxyUpstream`, `pfb_dns_proxy.parse_args`, `asyncio.Event`, `create_future`, `asyncio.create_task` · see C28, C34. Run serve() against a fake Unbound until ready and ask it `wire`: (reply, whether the observer socket exists in the working directory while it serves, how many queries Unbound was 
- L253 `_serve_and_ask.scenario` — operations `FakeProxyUpstream`, `pfb_dns_proxy.parse_args`, `asyncio.Event`, `create_future`, `asyncio.create_task`, `FakeUnbound`, `pfb_dns_proxy.serve` · see C28, C34.
- L283 `test_the_module_boots_and_the_observer_socket_exists_only_with_a_module` — inputs independent observer module, temporary module/config/feed · operations `pytest.mark.parametrize`, `_serve_and_ask`, `build_query`, `pytest.param`, `dnswire.parse` · see C28, C34.
- L298 `test_serve_starts_and_forwards_with_no_pfb_unbound_py_in_the_module_dir` — inputs pytest temp files, pytest restores patches · operations `pytest.mark.parametrize`, `monkeypatch.chdir`, `_serve_and_ask`, `module_dir.mkdir`, `build_query`, `dnswire.parse` · see C28, C34.
- L310 `test_the_real_process_starts_with_no_module_dir_forwards_and_stops_cleanly_on_sigterm` — inputs pytest temp files · operations `running_proxy`, `dnswire.parse`, `free_port`, `exists`, `asyncio.run`, `udp_exchange`, `build_query` · see C30, C32.

#### test_listen_errors.py

- L29 `IN_USE` — operations `os.strerror`.
- L30 `NOT_ON_THIS_BOX` — operations `os.strerror`.
- L31 `SKIPPED` — file verdict applies.
- L32 `NONE_BOUND` — file verdict applies.
- L33 `DOT_OFF` — file verdict applies.
- L34 `DNSBL_VIP4` — operations `socket.inet_aton`.
- L38 `busy_port` — operations `socket.create_server`, `occupant.getsockname` · see C10. A port something is listening on at 127.0.0.2 (and nothing at 127.0.0.1).
- L45 `no_boot` — inputs pytest restores patches · operations `monkeypatch.setattr`, `pytest.fail`. A boot() that fails the test: nothing boots when no address could be bound.
- L51 `quiet_boot` — inputs temporary module/config/feed, pytest restores patches · operations `monkeypatch.chdir`, `monkeypatch.setattr`, `real_boot` · see C34. The real module, booted from `module_dir` without its /var/log files.
- L55 `quiet_boot.boot_without_log_files` — operations `real_boot`, `monkeypatch.setattr` · see C34.
- L65 `_serve` — operations `pfb_dns_proxy.parse_args`, `asyncio.run`, `asyncio.Event`, `create_future`, `asyncio.create_task`, `scenario`, `pfb_dns_proxy.serve`. Run serve() until it is ready, ask its first address for a blocked name, stop it: (listening on, answers).
- L69 `_serve.scenario` — operations `asyncio.Event`, `create_future`, `asyncio.create_task`, `pfb_dns_proxy.serve`, `task.done`, `ready.result`, `stop.set`.
- L89 `_skip_lines` — operations `stderr.splitlines`.
- L93 `_dot_config` — inputs OpenSSL cert · operations `config.write_text`, `config_xml`, `cert_element`, `b64` · see C33.
- L100 `UNBINDABLE` — operations `pytest.param` · see C09, C10.
- L107 `test_an_address_that_cannot_bind_is_skipped_with_one_line_and_the_others_are_served` — inputs real occupied TCP port, temporary module/config/feed, boot spy, fd capture · operations `pytest.mark.parametrize`, `_serve`, `capfd.readouterr`, `_skip_lines`, `SKIPPED.format` · see C09, C10, C34.
- L126 `test_an_address_that_cannot_bind_is_skipped_wherever_it_is_in_the_list` — inputs real occupied TCP port, temporary module/config/feed, boot spy, fd capture · operations `_serve`, `_skip_lines`, `SKIPPED.format`, `capfd.readouterr` · see C10, C34.
- L137 `test_a_dot_address_that_cannot_bind_is_skipped_and_the_other_dot_addresses_are_served` — inputs pytest temp files, temporary module/config/feed, OpenSSL cert, boot spy, fd capture · operations `socket.create_server`, `_dot_config`, `_serve`, `_skip_lines`, `occupant.getsockname`, `SKIPPED.format`, `capfd.readouterr` · see C10, C33, C34.
- L156 `test_dot_that_binds_nowhere_does_not_stop_the_plain_listeners` — inputs pytest temp files, temporary module/config/feed, OpenSSL cert, boot spy, fd capture · operations `socket.create_server`, `_dot_config`, `_serve`, `_skip_lines`, `occupant.getsockname`, `SKIPPED.format`, `capfd.readouterr` · see C10, C33, C34.
- L180 `test_a_dot_setup_that_cannot_be_served_is_one_error_line_and_plain_dns_keeps_serving` — inputs pytest temp files, temporary module/config/feed, boot spy, fd capture · operations `pytest.mark.parametrize`, `config.write_text`, `_serve`, `config_xml`, `capfd.readouterr`, `line.startswith`, `err.splitlines` · see C34.
- L201 `test_when_no_address_binds_each_is_logged_once_and_it_exits_1_without_booting` — inputs real occupied TCP port, fd capture · operations `pfb_dns_proxy.main`, `err.splitlines`, `SKIPPED.format`, `capfd.readouterr` · see C09, C10.
- L215 `test_the_real_process_exits_1_with_one_line_per_address_when_none_can_be_bound` — inputs real occupied TCP port, pytest temp files · operations `subprocess.run`, `SKIPPED.format`, `run.stderr.splitlines` · see C09, C10.

#### test_integration_unbound.py

- L43 `IMAGE` — see C11.
- L44 `DOCKERFILE` — see C11.
- L49 `BUILD_TIMEOUT` — file verdict applies.
- L50 `ALLOWED_CLIENT` — file verdict applies.
- L51 `ALLOWED_CLIENT_TCP` — file verdict applies.
- L52 `REFUSED_CLIENT` — file verdict applies.
- L53 `VIP4` — operations `DNSBL_IPV4.split`.
- L54 `T` — operations `TypeVar`.
- L58 `AUTHORITATIVE` — file verdict applies.
- L71 `_conf` — inputs independent observer module. Loopback only, PROXYv2 on the same port, access-control applied to the PROXIED client address. `observer`: the python module is the upstream observer, as pfSense runs Unbound in pr
- L101 `LogTail` — operations `threading.Condition`, `subprocess.Popen`, `threading.Thread`, `self._thread.start`, `self._proc.kill`, `self._proc.wait`, `self._thread.join` · see C12, C31. Follows `docker logs -f`; tests wait on a condition for a line instead of sleeping.
- L104 `LogTail.__init__` — operations `threading.Condition`, `subprocess.Popen`, `threading.Thread`, `self._thread.start` · see C12, C31.
- L116 `LogTail._pump` — operations `self.lines.append`, `self._cond.notify_all`, `line.rstrip` · see C12, C31.
- L123 `LogTail.mark` — see C12, C31.
- L127 `LogTail.wait_for` — operations `self._cond.wait_for`, `AssertionError` · see C12, C31. Lines since `since`, once one of them contains `needle`; raises after the watchdog with what was seen.
- L134 `LogTail.close` — operations `self._proc.kill`, `self._proc.wait`, `self._thread.join` · see C12, C31.
- L140 `_docker` — operations `subprocess.run`, `pytest.fail`.
- L149 `_free_port` — operations `socket.socket`, `probe.bind`, `probe.getsockname` · see C32.
- L155 `RunningUnbound` — see C11, C12, C13, C31.
- L156 `RunningUnbound.__init__` — see C11, C12, C13, C31.
- L168 `RunningUnbound.socket_path` — see C11, C12, C13, C31. Where the proxy listens for the observer: beside the script, the working directory Unbound runs in.
- L173 `_run_unbound` — inputs pytest temp files, independent observer module · operations `_docker`, `FakeAuthoritative`, `_free_port`, `tmp_path_factory.mktemp`, `write_text`, `LogTail`, `pytest.fail` · see C11, C12, C13, C31.
- L207 `unbound` — inputs pytest temp files · operations `pytest.fixture`, `_run_unbound` · see C11, C12, C13, C31. Unbound as the proxy fronts it with the Resolver not forwarding: no python module at all.
- L213 `observed_unbound` — inputs pytest temp files · operations `pytest.fixture`, `_run_unbound` · see C11, C12, C13, C31. Unbound as the proxy fronts it with the Resolver forwarding: the python module is the upstream observer.
- L218 `AUTHORITATIVE_DELAY` — see C14.
- L222 `slow_authoritative` — inputs shared fake or Docker Unbound · see C11, C12, C13, C14.
- L230 `_through_frontend` — inputs boot/cwd/shim/LogFeed, shared fake or Docker Unbound · operations `asyncio.run`, `pfb_dns_proxy.Frontend`, `main`, `serve_plain`, `frontend.serve_observer`, `scenario`, `frontend.stop` · see C11, C12, C13, C34.
- L233 `_through_frontend.main` — operations `pfb_dns_proxy.Frontend`, `serve_plain`, `frontend.serve_observer`, `scenario`, `frontend.stop`.
- L246 `_answers` — operations `dnswire.parse`.
- L250 `_dnsbl_rows` — inputs boot/cwd/shim/LogFeed · operations `csv.reader`, `name.endswith` · see C34.
- L254 `test_blocked_name_is_answered_by_the_proxy_and_unbound_never_logs_it` — inputs boot/cwd/shim/LogFeed, shared fake or Docker Unbound · operations `unbound.tail.mark`, `_through_frontend`, `unbound.tail.wait_for`, `_answers`, `udp_exchange`, `build_query`, `_dnsbl_rows` · see C11, C12, C13, C34.
- L259 `test_blocked_name_is_answered_by_the_proxy_and_unbound_never_logs_it.scenario` — operations `udp_exchange`, `build_query`.
- L272 `test_allowed_name_carries_unbounds_answer_and_unbounds_log_shows_the_real_client` — inputs boot/cwd/shim/LogFeed, shared fake or Docker Unbound · operations `unbound.tail.mark`, `_through_frontend`, `unbound.tail.wait_for`, `dnswire.parse`, `udp_exchange`, `tcp_exchange`, `_answers` · see C11, C12, C13, C34.
- L277 `test_allowed_name_carries_unbounds_answer_and_unbounds_log_shows_the_real_client.scenario` — operations `udp_exchange`, `tcp_exchange`, `build_query`.
- L291 `test_client_in_a_refused_subnet_gets_refused_through_the_proxy` — inputs boot/cwd/shim/LogFeed, shared fake or Docker Unbound · operations `_through_frontend`, `udp_exchange`, `tcp_exchange`, `build_query`, `dnswire.parse` · see C11, C12, C13, C34.
- L292 `test_client_in_a_refused_subnet_gets_refused_through_the_proxy.scenario` — operations `udp_exchange`, `tcp_exchange`, `build_query`.
- L302 `test_cname_chain_reaching_a_blocked_name_gets_the_block_answer` — inputs boot/cwd/shim/LogFeed, shared fake or Docker Unbound · operations `unbound.tail.mark`, `_through_frontend`, `unbound.tail.wait_for`, `_dnsbl_rows`, `_answers`, `udp_exchange`, `build_query` · see C11, C12, C13, C34.
- L305 `test_cname_chain_reaching_a_blocked_name_gets_the_block_answer.scenario` — operations `udp_exchange`, `build_query`.
- L315 `test_safesearch_cname_redirect_gives_the_client_the_cname_and_the_chased_address` — inputs boot + SafeSearch CSV, shared fake or Docker Unbound · operations `unbound.tail.mark`, `_through_frontend`, `unbound.tail.wait_for`, `_answers`, `udp_exchange`, `dnswire.encode_name`, `build_query` · see C11, C12, C13, C34.
- L320 `test_safesearch_cname_redirect_gives_the_client_the_cname_and_the_chased_address.scenario` — operations `udp_exchange`, `build_query`.
- L340 `test_safesearch_target_without_an_address_gets_the_modules_baked_address` — inputs boot + SafeSearch CSV, shared fake or Docker Unbound · operations `pytest.mark.parametrize`, `unbound.tail.mark`, `_through_frontend`, `unbound.tail.wait_for`, `_answers`, `tcp_exchange`, `build_query` · see C11, C12, C13, C34.
- L345 `test_safesearch_target_without_an_address_gets_the_modules_baked_address.scenario` — operations `tcp_exchange`, `build_query`.
- L353 `test_dot_client_gets_dnsbl_and_unbound_answers_and_unbounds_log_shows_the_tls_client` — inputs boot/cwd/shim/LogFeed, shared fake or Docker Unbound, pytest temp files · operations `make_certificate`, `trust.write_bytes`, `config.write_text`, `pfsense_dot.read_settings`, `unbound.tail.mark`, `asyncio.run`, `unbound.tail.wait_for` · see C11, C12, C13, C32, C33, C34.
- L364 `test_dot_client_gets_dnsbl_and_unbound_answers_and_unbounds_log_shows_the_tls_client.main` — operations `pfb_dns_proxy.Frontend`, `serve_dot`, `pfsense_dot.server_context`, `dot_exchange`, `frontend.stop`, `build_query` · see C32, C33.
- L389 `test_without_a_module_a_listed_name_is_answered_by_unbound_and_its_log_shows_the_real_client` — inputs shared fake or Docker Unbound · operations `unbound.tail.mark`, `asyncio.run`, `unbound.tail.wait_for`, `pfb_dns_proxy.Frontend`, `main`, `serve_plain`, `_answers` · see C11, C12, C13.
- L394 `test_without_a_module_a_listed_name_is_answered_by_unbound_and_its_log_shows_the_real_client.main` — operations `pfb_dns_proxy.Frontend`, `serve_plain`, `udp_exchange`, `tcp_exchange`, `frontend.stop`, `build_query`.
- L412 `test_without_a_module_dot_forwards_a_listed_name_and_unbounds_log_shows_the_tls_client` — inputs shared fake or Docker Unbound, pytest temp files · operations `make_certificate`, `trust.write_bytes`, `config.write_text`, `pfsense_dot.read_settings`, `unbound.tail.mark`, `unbound.tail.wait_for`, `config_xml` · see C11, C12, C13, C32, C33.
- L423 `test_without_a_module_dot_forwards_a_listed_name_and_unbounds_log_shows_the_tls_client.main` — operations `pfb_dns_proxy.Frontend`, `serve_dot`, `pfsense_dot.server_context`, `frontend.stop`, `dot_exchange`, `build_query` · see C32, C33.
- L436 `test_the_real_process_starts_with_no_pfb_unbound_py_and_forwards_to_a_real_unbound` — inputs shared fake or Docker Unbound, pytest temp files · operations `unbound.tail.mark`, `unbound.tail.wait_for`, `running_proxy`, `_answers`, `asyncio.run`, `udp_exchange`, `build_query` · see C11, C12, C13, C30.
- L448 `ROUNDS` — file verdict applies.
- L453 `test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer` — inputs boot + bypass INI, shared fake or Docker Unbound, delayed responder · operations `pytest.mark.parametrize`, `unbound.tail.mark`, `_through_frontend`, `zip`, `_answers`, `unbound.tail.wait_for`, `exchange` · see C11, C12, C13, C14, C29, C34. Issue #3508 through the proxy: a Group Policy bypassed client and a filtered client query the same CNAME-to-a-listed-name at the same moment, Unbound resolves it (once or twice: me
- L466 `test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer.scenario` — operations `exchange`, `build_query` · see C13, C14, C29.
- L492 `NULL_ADDRESS` — file verdict applies.
- L493 `REAL_ADDRESS` — file verdict applies.
- L494 `SENTINEL` — operations `UpstreamVerdict`.
- L498 `Signature` — operations `dataclass`.
- L505 `SIGNATURES` — operations `Signature`, `UpstreamVerdict`.
- L551 `_fresh` — operations `uuid.uuid4`. A name nothing has asked for yet (Unbound's cache would answer a repeat without asking upstream).
- L556 `_upstream_blocks` — inputs boot/cwd/shim/LogFeed · operations `_dnsbl_rows`, `name.rstrip` · see C34. (b_type, label, feed, client, query type) of each upstream-block row logged for `name`.
- L562 `_logged_through` — inputs boot/cwd/shim/LogFeed · operations `asyncio.to_thread`, `bool`, `_upstream_blocks` · see C34. Return once `name`'s upstream-block row is logged: the observer's reports reach the proxy in the order Unbound made them, so every report of a query answered BEFORE `name` was aske
- L570 `test_each_upstream_signature_is_logged_as_the_module_logs_it_inside_unbound` — inputs boot + forwarding INI, shared Docker observer · operations `pytest.mark.parametrize`, `_through_frontend`, `_upstream_blocks`, `SIGNATURES.values`, `_fresh`, `SIGNATURES.keys`, `udp_exchange` · see C11, C12, C13, C34.
- L577 `test_each_upstream_signature_is_logged_as_the_module_logs_it_inside_unbound.scenario` — operations `udp_exchange`, `_logged_through`, `build_query` · see C13.
- L593 `test_an_upstream_block_is_logged_for_the_client_that_asked_over_udp_and_over_tcp` — inputs boot + forwarding INI, shared Docker observer · operations `_through_frontend`, `_fresh`, `UpstreamVerdict`, `_upstream_blocks`, `udp_exchange`, `tcp_exchange`, `_logged_through` · see C11, C12, C13, C34.
- L601 `test_an_upstream_block_is_logged_for_the_client_that_asked_over_udp_and_over_tcp.scenario` — operations `udp_exchange`, `tcp_exchange`, `_logged_through`, `build_query` · see C13.
- L613 `test_an_upstream_block_is_logged_once_when_unbound_fetched_it_not_for_each_client_it_answers` — inputs boot + forwarding INI, shared Docker observer · operations `UpstreamVerdict`, `_through_frontend`, `_fresh`, `count`, `asked_upstream`, `_upstream_blocks`, `udp_exchange` · see C11, C12, C13, C34. As inside Unbound: the callback fires per upstream fetch, so a repeat answered from the cache logs nothing.
- L622 `test_an_upstream_block_is_logged_once_when_unbound_fetched_it_not_for_each_client_it_answers.asked_upstream` — operations `count`, `name.lower`, `dnswire.parse` · see C13.
- L625 `test_an_upstream_block_is_logged_once_when_unbound_fetched_it_not_for_each_client_it_answers.scenario` — operations `asked_upstream`, `udp_exchange`, `_logged_through`, `build_query` · see C13.
- L638 `_ede_codes` — operations `struct.unpack`, `codes.append`.
- L655 `test_unbound_hides_the_upstream_signals_from_the_proxy_which_is_why_the_observer_exists` — inputs boot + forwarding INI, shared fake or Docker Unbound · operations `pytest.mark.parametrize`, `_fresh`, `dnswire.parse`, `_through_frontend`, `UpstreamVerdict`, `bool`, `_ede_codes` · see C11, C12, C13, C34, C36. The probe result the design rests on, pinned: a reply Unbound builds from an upstream block carries RA set, AA clear and no Extended DNS Error, even to a client that sent EDNS, so 
- L664 `test_unbound_hides_the_upstream_signals_from_the_proxy_which_is_why_the_observer_exists.scenario` — operations `udp_exchange`, `build_query` · see C13, C36.

#### test_hostile.py

- L36 `QTC` — see C16.
- L37 `ZONE` — file verdict applies.
- L38 `SLOW` — file verdict applies.
- L41 `_hdr` — operations `struct.pack`.
- L45 `_null_rr` — operations `struct.pack`.
- L49 `_chain_of_questions` — operations `bytearray`, `struct.pack`, `_hdr`. `count` questions, each name a pointer at the previous question's name: parsing all costs count^2/2 hops.
- L60 `_wide_name_questions` — operations `_hdr`. A 127-label name, then `count` questions that are each a pointer at it.
- L65 `_pointer_chain_rrs` — operations `bytearray`, `_null_rr`, `struct.pack`, `_hdr`. One question, then `count` RRs whose owners each point at the previous owner: the last name has `count` hops.
- L76 `_resolve_timed` — inputs boot/cwd/shim/LogFeed · operations `asyncio.run`, `pfb_dns_proxy.Frontend`, `time.perf_counter`, `scenario`, `frontend.resolve`, `FakeUnbound` · see C16, C34.
- L77 `_resolve_timed.scenario` — operations `pfb_dns_proxy.Frontend`, `time.perf_counter`, `frontend.resolve`, `FakeUnbound` · see C16.
- L89 `test_a_chain_of_200_compression_pointers_is_rejected_in_milliseconds` — operations `time.perf_counter`, `pytest.raises`, `dnswire.parse`, `_pointer_chain_rrs` · see C16.
- L96 `test_a_chain_of_100_compression_pointers_is_still_a_name` — operations `dnswire.parse`, `_pointer_chain_rrs` · see C16.
- L106 `test_a_query_without_exactly_one_question_gets_a_header_only_formerr_without_being_parsed` — inputs boot/cwd/shim/LogFeed · operations `pytest.mark.parametrize`, `_resolve_timed`, `dnswire.parse`, `_chain_of_questions`, `_wide_name_questions`, `_hdr` · see C16, C34.
- L117 `test_a_query_carrying_more_than_8_other_records_gets_a_header_only_formerr` — inputs boot/cwd/shim/LogFeed · operations `pytest.mark.parametrize`, `_resolve_timed`, `_null_rr`, `dnswire.parse`, `_hdr`, `dnswire.encode_name` · see C34.
- L130 `test_a_truncated_packet_with_qr_set_is_dropped_not_answered_with_formerr` — inputs boot/cwd/shim/LogFeed · operations `struct.pack`, `_resolve_timed` · see C34.
- L138 `_Collector` — operations `self.replies.append` · see C17, C28.
- L139 `_Collector.__init__` — see C17, C28.
- L142 `_Collector.datagram_received` — operations `self.replies.append` · see C17, C28.
- L146 `test_udp_queries_beyond_the_in_flight_limit_are_dropped_with_one_log_line` — inputs boot/cwd/shim/LogFeed, pytest restores patches · operations `monkeypatch.setattr`, `asyncio.run`, `scenario`, `FakeProxyUpstream`, `pfb_dns_proxy.Frontend`, `_Collector`, `FakeUnbound` · see C17, C28, C34.
- L152 `test_udp_queries_beyond_the_in_flight_limit_are_dropped_with_one_log_line.scenario` — operations `FakeProxyUpstream`, `pfb_dns_proxy.Frontend`, `_Collector`, `FakeUnbound`, `serve_plain`, `create_datagram_endpoint`, `transport.close` · see C17, C28.
- L179 `test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail` — inputs boot/cwd/shim/LogFeed, pytest restores patches · operations `monkeypatch.setattr`, `pfb_dns_proxy.Frontend`, `kwargs.get`, `OSError`, `real`, `serve_plain`, `dnswire.parse` · see C34.
- L188 `test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail.out_of_descriptors` — operations `kwargs.get`, `OSError`, `real`.
- L193 `test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail.scenario` — operations `pfb_dns_proxy.Frontend`, `monkeypatch.setattr`, `serve_plain`, `frontend.stop`, `udp_exchange`, `build_query`.
- L209 `test_a_tcp_client_that_stops_reading_loses_its_connection` — inputs boot/cwd/shim/LogFeed, pytest restores patches · operations `monkeypatch.setattr`, `asyncio.run`, `pfb_dns_proxy.Frontend`, `scenario`, `real_drain`, `serve_plain`, `build_query` · see C34.
- L213 `test_a_tcp_client_that_stops_reading_loses_its_connection.drain_that_never_finishes_on_the_server_side` — operations `real_drain`, `self.get_extra_info`, `asyncio.sleep`.
- L220 `test_a_tcp_client_that_stops_reading_loses_its_connection.scenario` — operations `pfb_dns_proxy.Frontend`, `monkeypatch.setattr`, `serve_plain`, `build_query`, `writer.write`, `writer.close`, `asyncio.open_connection`.
- L243 `test_a_hung_test_is_failed_by_the_alarm_instead_of_stalling_the_run` — inputs pytest temp files · operations `write_text`, `subprocess.run` · see C19, C27.
- L262 `_AnswersOnceThenCloses` — operations `self.headers.append`, `self.unbound.answer`, `writer.write`, `writer.close`, `reader.readexactly`, `struct.unpack`, `writer.drain`. An upstream that drops each TCP connection after one reply, as Unbound does when a connection idles out.
- L265 `_AnswersOnceThenCloses._tcp_client` — operations `self.headers.append`, `self.unbound.answer`, `writer.write`, `writer.close`, `reader.readexactly`, `struct.unpack`, `writer.drain` · see C18, C28.
- L279 `test_an_upstream_tcp_connection_unbound_closed_while_idle_is_reopened_once` — inputs boot/cwd/shim/LogFeed · operations `asyncio.run`, `scenario`, `_AnswersOnceThenCloses`, `pfb_dns_proxy.Frontend`, `FakeUnbound`, `serve_plain`, `writer.close` · see C18, C28, C34.
- L280 `test_an_upstream_tcp_connection_unbound_closed_while_idle_is_reopened_once.scenario` — operations `_AnswersOnceThenCloses`, `pfb_dns_proxy.Frontend`, `FakeUnbound`, `serve_plain`, `writer.close`, `asyncio.open_connection`, `build_query` · see C18, C28.
- L306 `test_the_question_class_reaches_the_module` — inputs boot/cwd/shim/LogFeed, pytest restores patches · operations `monkeypatch.setattr`, `dnswire.encode`, `_resolve_timed`, `seen.append`, `real`, `dnswire.Message`, `dnswire.Question` · see C34.
- L310 `test_the_question_class_reaches_the_module.spy` — operations `seen.append`, `real`.
- L320 `test_a_name_first_written_beyond_the_14_bit_pointer_range_is_never_a_pointer_target` — operations `dnswire.RR`, `dnswire.encode`, `dnswire.Message`, `dnswire.parse`.
- L333 `_ScriptedUnbound` — operations `self.script`, `dnswire.parse`, `self.transport.sendto`, `split_proxy_header` · see C15. A UDP Unbound that answers each query (PROXYv2 header stripped) with the datagrams `script` returns for it.
- L336 `_ScriptedUnbound.__init__` — see C15.
- L340 `_ScriptedUnbound.connection_made` — see C15.
- L343 `_ScriptedUnbound.datagram_received` — operations `self.script`, `dnswire.parse`, `self.transport.sendto`, `split_proxy_header` · see C15.
- L349 `_reply_for` — operations `dnswire.encode`, `dnswire.Message`, `dnswire.rr_from_text` · see C15.
- L356 `_asked_over_udp` — inputs boot/cwd/shim/LogFeed · operations `dnswire.parse`, `pfb_dns_proxy.Frontend`, `asyncio.run`, `create_datagram_endpoint`, `serve_plain`, `upstream.close`, `scenario` · see C15, C34. What a client gets for ALLOWED (qid 0x1234) over UDP when Unbound's datagrams are whatever `script` says.
- L359 `_asked_over_udp.scenario` — operations `pfb_dns_proxy.Frontend`, `create_datagram_endpoint`, `serve_plain`, `upstream.close`, `upstream.get_extra_info`, `frontend.stop`, `asyncio.get_running_loop` · see C15.
- L374 `test_upstream_replies_with_another_id_or_under_2_bytes_are_ignored_until_the_right_one_arrives` — inputs boot/cwd/shim/LogFeed · operations `_asked_over_udp`, `_reply_for` · see C15, C34.
- L377 `test_upstream_replies_with_another_id_or_under_2_bytes_are_ignored_until_the_right_one_arrives.script` — operations `_reply_for` · see C15.
- L387 `test_only_upstream_replies_that_are_not_for_this_query_give_servfail_after_the_timeout` — inputs boot/cwd/shim/LogFeed · operations `pytest.mark.parametrize`, `_asked_over_udp`, `_reply_for` · see C15, C34.
- L390 `test_only_upstream_replies_that_are_not_for_this_query_give_servfail_after_the_timeout.script` — operations `_reply_for` · see C15.

#### test_frontend_e2e.py

- L34 `CLIENT` — file verdict applies.
- L35 `VIP4` — operations `DNSBL_IPV4.split`.
- L36 `ZONE` — file verdict applies.
- L49 `_resolve` — inputs boot/cwd/shim/LogFeed · operations `pfb_dns_proxy.Frontend`, `asyncio.run`, `frontend.resolve` · see C34.
- L54 `_answers` — file verdict applies.
- L58 `_log_rows` — inputs boot/cwd/shim/LogFeed · operations `csv.reader`, `log.endswith` · see C34.
- L65 `test_blocked_name_gets_the_block_answer_and_never_reaches_unbound` — inputs boot/cwd/shim/LogFeed · operations `FakeUnbound`, `build_query`, `dnswire.parse`, `_answers`, `_resolve` · see C34.
- L79 `test_blocked_aaaa_gets_the_ipv6_block_address` — inputs boot/cwd/shim/LogFeed · operations `dnswire.parse`, `_resolve`, `build_query`, `FakeUnbound`, `ipaddress.IPv6Address` · see C34.
- L86 `test_blocked_type_without_an_address_gets_nodata_with_soa` — inputs boot/cwd/shim/LogFeed · operations `FakeUnbound`, `dnswire.parse`, `rdata.startswith`, `_resolve`, `build_query` · see C34.
- L95 `test_block_answer_keeps_the_client_case_clears_rd_and_echoes_edns` — inputs boot/cwd/shim/LogFeed · operations `build_query`, `dnswire.parse`, `_resolve`, `FakeUnbound` · see C21, C34.
- L104 `test_block_is_logged_with_the_feed_and_the_client_address` — inputs boot/cwd/shim/LogFeed · operations `_resolve`, `_log_rows`, `build_query`, `FakeUnbound` · see C34.
- L111 `test_noaaaa_answer_is_nodata_and_fires_the_reply_callback` — inputs boot/cwd/shim/LogFeed, pytest restores patches · operations `monkeypatch.setitem`, `FakeUnbound`, `dnswire.parse`, `calls.append`, `real`, `_resolve`, `build_query` · see C20, C34.
- L115 `test_noaaaa_answer_is_nodata_and_fires_the_reply_callback.spy` — operations `calls.append`, `real` · see C20.
- L127 `test_python_control_txt_answer_round_trips_through_the_codec` — inputs boot/cwd/shim/LogFeed · operations `dnswire.parse`, `_answers`, `_resolve`, `build_query`, `text.encode` · see C34.
- L139 `test_allowed_name_is_forwarded_and_the_reply_relayed_byte_for_byte` — inputs boot/cwd/shim/LogFeed · operations `FakeUnbound`, `build_query`, `_resolve`, `answer`, `_answers`, `_log_rows`, `dnswire.parse` · see C34.
- L149 `test_unbound_reply_is_relayed_byte_for_byte_even_where_our_encoder_would_differ` — inputs boot/cwd/shim/LogFeed · operations `_resolve`, `struct.pack`, `build_query` · see C34.
- L163 `test_unbound_reply_is_relayed_byte_for_byte_even_where_our_encoder_would_differ.forward` — file verdict applies.
- L169 `test_forwarded_reply_is_logged_against_the_client_not_the_proxy` — inputs boot/cwd/shim/LogFeed · operations `_resolve`, `_log_rows`, `build_query`, `FakeUnbound` · see C34.
- L176 `test_cname_chain_reaching_a_blocked_name_gets_the_block_answer` — inputs boot/cwd/shim/LogFeed · operations `FakeUnbound`, `build_query`, `_resolve`, `_log_rows`, `answer`, `_answers`, `dnswire.parse` · see C34.
- L187 `test_cname_chain_to_an_allowed_name_is_relayed_unchanged` — inputs boot/cwd/shim/LogFeed · operations `build_query`, `_resolve`, `answer`, `FakeUnbound` · see C34.
- L192 `test_non_query_opcode_bypasses_the_module_and_goes_to_unbound` — inputs boot/cwd/shim/LogFeed · operations `seen.append`, `struct.pack`, `_resolve` · see C34.
- L195 `test_non_query_opcode_bypasses_the_module_and_goes_to_unbound.forward` — operations `seen.append`.
- L208 `test_header_only_query_without_a_question_gets_formerr` — inputs boot/cwd/shim/LogFeed · operations `struct.pack`, `dnswire.parse`, `_resolve`, `FakeUnbound` · see C34.
- L214 `test_query_with_a_broken_question_gets_formerr` — inputs boot/cwd/shim/LogFeed · operations `struct.pack`, `dnswire.parse`, `_resolve`, `FakeUnbound` · see C34.
- L219 `test_packets_that_are_not_queries_are_dropped` — inputs boot/cwd/shim/LogFeed · operations `FakeUnbound`, `answer`, `build_query`, `_resolve` · see C34.
- L227 `test_unbound_not_answering_gives_servfail` — inputs boot/cwd/shim/LogFeed · operations `build_query`, `dnswire.parse`, `_resolve` · see C34.
- L228 `test_unbound_not_answering_gives_servfail.silent` — file verdict applies.
- L236 `test_refused_reply_without_a_question_section_is_relayed_and_logged_as_refused` — inputs boot/cwd/shim/LogFeed · operations `struct.pack`, `_log_rows`, `_resolve`, `build_query` · see C34.
- L240 `test_refused_reply_without_a_question_section_is_relayed_and_logged_as_refused.forward` — file verdict applies.
- L248 `test_unparseable_unbound_reply_gives_servfail` — inputs boot/cwd/shim/LogFeed · operations `dnswire.parse`, `_resolve`, `build_query` · see C34.
- L249 `test_unparseable_unbound_reply_gives_servfail.garbage` — file verdict applies.
- L255 `test_module_exception_gives_servfail` — inputs boot/cwd/shim/LogFeed, pytest restores patches · operations `monkeypatch.setattr`, `FakeUnbound`, `RuntimeError`, `dnswire.parse`, `_resolve`, `build_query` · see C34.
- L256 `test_module_exception_gives_servfail.explode` — operations `RuntimeError`.
- L265 `test_module_error_state_gives_servfail` — inputs boot/cwd/shim/LogFeed, pytest restores patches · operations `monkeypatch.setattr`, `dnswire.parse`, `_resolve`, `build_query`, `FakeUnbound` · see C34.
- L266 `test_module_error_state_gives_servfail.fail` — file verdict applies.
- L274 `test_restart_next_without_a_planted_cname_referral_gives_servfail` — inputs boot/cwd/shim/LogFeed, pytest restores patches · operations `monkeypatch.setattr`, `dnswire.parse`, `_resolve`, `build_query`, `FakeUnbound` · see C34.
- L277 `test_restart_next_without_a_planted_cname_referral_gives_servfail.restart` — file verdict applies.
- L285 `test_nxdomain_return_rcode_is_a_bare_nxdomain_even_when_unbound_found_records` — inputs boot/cwd/shim/LogFeed, pytest restores patches · operations `monkeypatch.setattr`, `dnswire.parse`, `real`, `_resolve`, `build_query`, `FakeUnbound` · see C34.
- L290 `test_nxdomain_return_rcode_is_a_bare_nxdomain_even_when_unbound_found_records.nxdomain_block` — operations `real`.
- L302 `test_finished_without_any_message_is_servfail` — inputs boot/cwd/shim/LogFeed, pytest restores patches · operations `monkeypatch.setattr`, `dnswire.parse`, `_resolve`, `build_query`, `FakeUnbound` · see C34.
- L303 `test_finished_without_any_message_is_servfail.finish_empty` — file verdict applies.
- L311 `test_servfail_goes_to_the_servfail_callback_not_the_reply_callback` — inputs boot/cwd/shim/LogFeed, pytest restores patches · operations `_resolve`, `monkeypatch.setitem`, `build_query`, `kinds.append`, `recorder` · see C20, C34.
- L316 `test_servfail_goes_to_the_servfail_callback_not_the_reply_callback.recorder` — operations `kinds.append` · see C20.
- L317 `test_servfail_goes_to_the_servfail_callback_not_the_reply_callback.recorder.record` — operations `kinds.append` · see C20.
- L326 `test_servfail_goes_to_the_servfail_callback_not_the_reply_callback.silent` — see C20.
- L346 `test_proxy_endpoints_share_one_family_and_drop_scope_ids` — operations `pytest.mark.parametrize`, `pfb_dns_proxy.proxy_endpoints`.
- L352 `test_shutdown_gives_back_the_stderr_init_standard_replaced` — inputs temporary module/config/feed, pytest restores patches · operations `monkeypatch.chdir`, `monkeypatch.setattr`, `pfb_dns_proxy.boot`, `pfb_dns_proxy.shutdown` · see C34.
- L367 `test_module_without_a_log_dir_gets_a_stderr_sink_instead_of_recursing` — inputs pytest restores patches, pytest temp files · operations `monkeypatch.setattr`, `pfb_dns_proxy.ensure_stderr_sink` · see C34.
- L384 `test_parse_hostport_handles_ipv4_ipv6_and_rejects_garbage` — operations `pfb_dns_proxy.parse_hostport`, `pytest.raises`.
- L392 `test_cli_defaults_match_the_documented_contract` — operations `pfb_dns_proxy.parse_args`.
- L402 `test_udp_and_tcp_listeners_block_locally_and_forward_with_a_proxyv2_header` — inputs boot/cwd/shim/LogFeed · operations `FakeUnbound`, `asyncio.run`, `answer`, `scenario`, `build_query`, `FakeProxyUpstream`, `pfb_dns_proxy.Frontend` · see C28, C34.
- L405 `test_udp_and_tcp_listeners_block_locally_and_forward_with_a_proxyv2_header.scenario` — operations `FakeProxyUpstream`, `pfb_dns_proxy.Frontend`, `serve_plain`, `SimpleNamespace`, `udp_exchange`, `tcp_exchange`, `frontend.stop` · see C28.
- L433 `test_tcp_client_connection_reuses_one_upstream_connection_and_header` — inputs boot/cwd/shim/LogFeed · operations `asyncio.run`, `scenario`, `FakeProxyUpstream`, `pfb_dns_proxy.Frontend`, `FakeUnbound`, `serve_plain`, `writer.close` · see C28, C34.
- L434 `test_tcp_client_connection_reuses_one_upstream_connection_and_header.scenario` — operations `FakeProxyUpstream`, `pfb_dns_proxy.Frontend`, `FakeUnbound`, `serve_plain`, `writer.close`, `asyncio.open_connection`, `build_query` · see C28.
- L456 `test_udp_query_unanswered_by_unbound_gets_servfail` — inputs boot/cwd/shim/LogFeed · operations `dnswire.parse`, `asyncio.run`, `FakeProxyUpstream`, `pfb_dns_proxy.Frontend`, `scenario`, `FakeUnbound`, `serve_plain` · see C28, C34.
- L457 `test_udp_query_unanswered_by_unbound_gets_servfail.scenario` — operations `FakeProxyUpstream`, `pfb_dns_proxy.Frontend`, `FakeUnbound`, `serve_plain`, `frontend.stop`, `udp_exchange`, `build_query` · see C28.
- L470 `test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down` — inputs temporary module/config/feed, pytest restores patches · operations `monkeypatch.chdir`, `monkeypatch.setattr`, `sys.modules.get`, `pfb_dns_proxy.parse_args`, `asyncio.run`, `real_boot`, `booted_modules.append` · see C34.
- L479 `test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down.boot_without_log_files` — operations `real_boot`, `booted_modules.append`, `monkeypatch.setattr` · see C34.
- L490 `test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down.scenario` — operations `asyncio.Event`, `create_future`, `asyncio.create_task`, `pfb_dns_proxy.serve`, `stop.set`, `asyncio.get_running_loop`, `asyncio.wait_for` · see C34.

#### test_dot.py

- L38 `CRT` — file verdict applies.
- L39 `KEY` — file verdict applies.
- L40 `CA1` — file verdict applies.
- L41 `CA2` — file verdict applies.
- L42 `VIP4` — operations `DNSBL_IPV4.split`.
- L43 `ZONE` — file verdict applies.
- L44 `OTHER` — operations `cert_element`, `b64`.
- L47 `_write_config` — inputs pytest temp files · operations `path.write_text`, `config_xml`, `cert_element`, `b64`. config.xml with the wanted DoT settings; by default the matching <cert> sits behind a decoy.
- L59 `test_enabled_resolver_gives_its_port_certificate_and_key` — inputs pytest temp files · operations `pfsense_dot.read_settings`, `_write_config`.
- L68 `test_tls_port_is_pfsenses_tlsport_and_falls_back_to_853_when_it_is_not_a_port` — inputs pytest temp files · operations `pytest.mark.parametrize`, `pfsense_dot.read_settings`, `_write_config`.
- L74 `test_the_ca_chain_follows_the_certificate_as_unbound_is_given_it` — inputs pytest temp files · operations `pfsense_dot.read_settings`, `ca_element`, `_write_config`, `join`, `cert_element`, `b64`.
- L84 `test_a_ca_chain_that_loops_or_breaks_ends_instead_of_hanging` — inputs pytest temp files · operations `cert_element`, `ca_element`, `join`, `b64`, `pfsense_dot.read_settings`, `_write_config`.
- L91 `GOOD` — operations `cert_element`, `b64`.
- L116 `test_a_resolver_that_cannot_serve_dot_is_a_clear_error` — inputs pytest temp files · operations `pytest.mark.parametrize`, `kwargs.setdefault`, `_write_config`, `pytest.raises`, `pfsense_dot.read_settings`, `pytest.param`, `cert_element`.
- L126 `test_the_resolvers_own_dot_switch_does_not_decide_whether_dot_is_served` — inputs pytest temp files · operations `off.mkdir`, `on.mkdir`, `_write_config`, `pfsense_dot.read_settings`, `without_switch.read_text`, `with_switch.read_text`. The caller's --dot decides: the Resolver's own DoT is turned off while the proxy serves it.
- L140 `test_a_missing_or_malformed_config_is_a_clear_error` — inputs pytest temp files · operations `broken.write_text`, `pytest.raises`, `pfsense_dot.read_settings`, `re.escape`.
- L152 `test_the_context_is_loaded_from_private_files_that_do_not_outlive_it` — inputs OpenSSL cert, pytest restores patches · operations `monkeypatch.setattr`, `pfsense_dot.server_context`, `paths.extend`, `seen.append`, `real`, `pfsense_dot.DotSettings`, `parent.exists` · see C33.
- L159 `test_the_context_is_loaded_from_private_files_that_do_not_outlive_it.spy` — operations `paths.extend`, `seen.append`, `real`, `stat.S_IMODE`, `os.stat`.
- L173 `test_a_certificate_that_does_not_load_is_a_clear_error` — inputs OpenSSL cert · operations `pfsense_dot.DotSettings`, `pytest.raises`, `pfsense_dot.server_context` · see C22, C33.
- L183 `test_the_temporary_key_files_are_gone_after_a_failed_load` — inputs pytest temp files, pytest restores patches · operations `pytest.mark.parametrize`, `scratch.mkdir`, `monkeypatch.setattr`, `keys.mkdir`, `pfsense_dot.DotSettings`, `OSError`, `during_load.append`.
- L199 `test_the_temporary_key_files_are_gone_after_a_failed_load.refuse` — operations `OSError`.
- L202 `test_the_temporary_key_files_are_gone_after_a_failed_load.spy` — operations `during_load.append`, `real`, `scratch.iterdir`.
- L216 `test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address` — inputs temporary module/config/feed, pytest temp files, OpenSSL cert, pytest restores patches · operations `trust.write_bytes`, `free_port`, `_write_config`, `monkeypatch.chdir`, `monkeypatch.setattr`, `asyncio.run`, `real_boot` · see C28, C32, C33, C34.
- L230 `test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address.boot_without_log_files` — operations `real_boot`, `monkeypatch.setattr` · see C28, C32, C33, C34.
- L237 `test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address.scenario` — operations `FakeProxyUpstream`, `pfb_dns_proxy.parse_args`, `asyncio.Event`, `create_future`, `asyncio.create_task`, `FakeUnbound`, `pfb_dns_proxy.serve` · see C28, C32, C33, C34.
- L268 `test_tls_1_2_and_1_3_clients_are_both_served` — inputs boot/cwd/shim/LogFeed, pytest temp files, OpenSSL cert · operations `pytest.mark.parametrize`, `trust.write_bytes`, `asyncio.run`, `pfb_dns_proxy.Frontend`, `scenario`, `serve_dot`, `pfsense_dot.server_context` · see C33, C34.
- L275 `test_tls_1_2_and_1_3_clients_are_both_served.scenario` — operations `pfb_dns_proxy.Frontend`, `serve_dot`, `pfsense_dot.server_context`, `dot_exchange`, `frontend.stop`, `pfsense_dot.DotSettings`, `build_query` · see C33.
- L293 `test_cli_dot_options_default_to_off_and_pfsenses_config_path` — operations `pfb_dns_proxy.parse_args`.
- L300 `test_an_encrypted_private_key_is_refused_without_prompting_and_plain_dns_keeps_serving` — inputs temporary module/config/feed, pytest temp files · operations `keys.mkdir`, `make_certificate`, `_write_config`, `join`, `error.startswith`, `subprocess.Popen`, `threading.Timer` · see C33, C34.

#### test_dnswire.py

- L11 `WWW` — file verdict applies.
- L12 `IN` — file verdict applies.
- L15 `_hdr` — operations `struct.pack`.
- L19 `_rr` — operations `struct.pack`.
- L23 `_response` — operations `Message`, `dnswire.encode`, `Question`, `dnswire.rr_from_text`. A response with one RR of every supported type, owners equal to the question name.
- L44 `test_encode_query_matches_hand_built_bytes` — operations `Message`, `dnswire.encode`, `Question`, `_hdr`.
- L49 `test_parse_hand_built_query` — operations `dnswire.parse`, `Question`, `_hdr`.
- L56 `test_response_round_trips_and_compresses_owner_names` — operations `_response`, `dnswire.parse`, `wire.count`, `RR`, `dnswire.encode`.
- L75 `test_parse_expands_compression_pointers_inside_rdata` — operations `_rr`, `dnswire.parse`, `struct.pack`, `_hdr`.
- L89 `test_parse_keeps_rdata_of_types_that_may_not_be_compressed` — operations `dnswire.parse`, `struct.pack`, `_rr`, `_hdr`.
- L95 `test_parse_ignores_bytes_after_the_last_record` — operations `dnswire.parse`, `_hdr`.
- L100 `test_names_round_trip_escaped_labels` — operations `dnswire.parse`, `dnswire.encode_name`, `_hdr`.
- L109 `test_opt_record_marks_edns_and_carries_the_do_bit` — operations `dnswire.make_opt`, `dnswire.encode`, `Message`, `dnswire.parse`, `Question`.
- L133 `test_rr_from_text_builds_the_wire_rdata` — operations `pytest.mark.parametrize`, `dnswire.rr_from_text`, `text.split`, `struct.pack`.
- L153 `test_rr_from_text_rejects_what_it_cannot_encode` — operations `pytest.mark.parametrize`, `pytest.raises`, `dnswire.rr_from_text`.
- L162 `test_every_truncation_of_a_valid_response_is_rejected` — operations `pytest.mark.parametrize`, `pytest.raises`, `dnswire.parse`, `_response`.
- L167 `test_pointer_to_itself_is_rejected` — operations `pytest.raises`, `dnswire.parse`, `_hdr`.
- L172 `test_forward_pointer_is_rejected` — operations `pytest.raises`, `dnswire.parse`, `_hdr`.
- L177 `test_two_pointers_aimed_at_each_other_are_rejected` — operations `pytest.raises`, `dnswire.parse`, `_hdr`.
- L184 `test_truncated_pointer_is_rejected` — operations `pytest.raises`, `dnswire.parse`, `_hdr`.
- L190 `test_label_longer_than_63_or_reserved_type_is_rejected` — operations `pytest.mark.parametrize`, `pytest.raises`, `dnswire.parse`, `_hdr`.
- L197 `test_encoding_a_label_longer_than_63_is_rejected` — operations `pytest.raises`, `dnswire.encode_name`.
- L202 `test_name_of_255_octets_is_accepted_and_256_is_not` — operations `pytest.raises`, `dnswire.parse`, `dnswire.encode_name`, `_hdr`.
- L211 `test_empty_label_in_the_middle_of_a_name_is_rejected` — operations `pytest.raises`, `dnswire.encode_name`.
- L216 `test_question_count_zero_parses_to_no_questions` — operations `dnswire.parse`, `_hdr`.
- L221 `test_header_counts_larger_than_the_packet_are_rejected_before_parsing` — operations `pytest.raises`, `dnswire.parse`, `_hdr`.
- L226 `test_header_shorter_than_twelve_bytes_is_rejected` — operations `pytest.raises`, `dnswire.parse`.
- L231 `test_rdlength_beyond_the_packet_is_rejected` — operations `pytest.raises`, `dnswire.parse`, `struct.pack`, `_hdr`.
- L237 `test_name_inside_rdata_that_runs_past_rdlength_is_rejected` — operations `pytest.raises`, `dnswire.parse`, `struct.pack`, `_hdr`.

#### test_connection_limits.py

- L29 `ZONE` — file verdict applies.
- L33 `WatchedFrontend` — operations `__init__`, `asyncio.Queue`, `self.finished.put_nowait`, `_tcp_client`. A Frontend that reports each finished TCP/DoT client handler, so a test waits for a slot to free, not polls.
- L36 `WatchedFrontend.__init__` — operations `__init__`, `asyncio.Queue`.
- L40 `WatchedFrontend._tcp_client` — operations `self.finished.put_nowait`, `_tcp_client`.
- L48 `Listener` — operations `asyncio.wait_for`, `serve_dot`, `serve_plain`, `open_dot`, `asyncio.open_connection` · see C26, C33.
- L53 `Listener.start` — operations `serve_dot`, `serve_plain` · see C26, C33.
- L60 `Listener.connect` — operations `asyncio.wait_for`, `open_dot`, `asyncio.open_connection` · see C26, C33.
- L66 `_listener` — inputs OpenSSL cert · operations `trust.write_bytes`, `Listener`, `pfsense_dot.server_context`, `pfsense_dot.DotSettings` · see C26, C33.
- L74 `listener` — inputs pytest temp files, OpenSSL cert · operations `pytest.fixture`, `_listener` · see C26, C33.
- L79 `dot_listener` — inputs pytest temp files, OpenSSL cert · operations `_listener` · see C26, C33.
- L83 `_framed` — operations `struct.pack`.
- L87 `_ask` — operations `writer.write`, `dnswire.parse`, `_framed`, `writer.drain`, `struct.unpack`, `build_query`, `asyncio.wait_for`.
- L95 `_until_closed` — operations `pytest.fail`, `asyncio.wait_for`, `reader.read`. What the server sent before it closed the connection; a reset or a TLS abort is a close too.
- L108 `_served` — inputs TCP/DoT fixture · operations `listener.connect`, `_ask` · see C25. A connection that is accepted and answered, so its slot is taken before the next client connects.
- L116 `_slot_freed` — operations `asyncio.wait_for`, `pytest.fail`, `frontend.finished.get`. Wait for one client handler to finish; one that never ran or never finished fails at the watchdog.
- L124 `_handshake_outcome` — inputs TCP/DoT fixture · operations `writer.close`, `listener.connect`. Whether a DoT client's TLS handshake with `server` failed (EOF or reset) or produced a session.
- L134 `_hello_answer` — operations `wrap_bio`, `ssl.MemoryBIO`, `hello.do_handshake`, `asyncio.wait_for`, `writer.write`, `writer.close`, `ssl.create_default_context`. Everything `server` sends, before it closes, in answer to a bare TLS ClientHello (this side never goes on).
- L150 `_turned_away` — inputs TCP/DoT fixture · operations `_slot_freed`, `listener.connect`, `writer.write`, `writer.close`, `_framed`, `_until_closed`, `build_query`. Connect over the cap and send a query; returns what the server sent back before closing (nothing). A DoT client is refused during its handshake, so for it the connect itself fails;
- L172 `TRACEBACK_HEADER` — file verdict applies.
- L175 `_tracebacks_logged` — inputs logging capture · operations `r.getMessage`, `stderr.splitlines`. What carries a traceback: log records with exc_info or a traceback in their text, and stderr lines of one.
- L181 `_overload_lines` — file verdict applies.
- L188 `test_connections_beyond_the_cap_are_closed_unread_and_the_others_keep_working` — inputs boot/cwd/shim/LogFeed, TCP/DoT fixture, pytest restores patches · operations `monkeypatch.setattr`, `asyncio.run`, `scenario`, `FakeProxyUpstream`, `WatchedFrontend`, `_overload_lines`, `FakeUnbound` · see C25, C26, C28, C34.
- L194 `test_connections_beyond_the_cap_are_closed_unread_and_the_others_keep_working.scenario` — operations `FakeProxyUpstream`, `WatchedFrontend`, `FakeUnbound`, `listener.start`, `close`, `_served`, `_ask` · see C25, C26, C28.
- L221 `test_a_new_overload_after_the_clients_drained_is_logged_again` — inputs boot/cwd/shim/LogFeed, TCP/DoT fixture, pytest restores patches · operations `monkeypatch.setattr`, `asyncio.run`, `FakeProxyUpstream`, `WatchedFrontend`, `scenario`, `FakeUnbound`, `listener.start` · see C25, C26, C28, C34.
- L227 `test_a_new_overload_after_the_clients_drained_is_logged_again.scenario` — operations `FakeProxyUpstream`, `WatchedFrontend`, `FakeUnbound`, `listener.start`, `lines_after_burst.append`, `close`, `frontend.stop` · see C25, C26, C28.
- L245 `test_the_default_idle_timeout_is_30_seconds` — file verdict applies. Unbound's tcp-idle-timeout default. The tests around it shorten the timeout, so nothing else pins this value.
- L250 `test_a_client_that_sends_nothing_holds_its_slot_only_until_the_idle_timeout` — inputs boot/cwd/shim/LogFeed, TCP/DoT fixture, pytest restores patches · operations `monkeypatch.setattr`, `asyncio.run`, `WatchedFrontend`, `scenario`, `listener.start`, `listener.connect`, `silent_writer.close` · see C24, C25, C26, C34.
- L255 `test_a_client_that_sends_nothing_holds_its_slot_only_until_the_idle_timeout.scenario` — operations `WatchedFrontend`, `listener.start`, `listener.connect`, `silent_writer.close`, `_turned_away`, `_until_closed`, `frontend.finished.get` · see C24, C25, C26.
- L274 `test_the_tcp_cap_does_not_limit_udp` — inputs boot/cwd/shim/LogFeed · operations `dnswire.parse`, `pfb_dns_proxy.Frontend`, `asyncio.run`, `serve_plain`, `scenario`, `frontend.stop`, `udp_exchange` · see C34.
- L275 `test_the_tcp_cap_does_not_limit_udp.scenario` — operations `pfb_dns_proxy.Frontend`, `serve_plain`, `frontend.stop`, `udp_exchange`, `build_query`.
- L287 `_ResetBeforeTheHandlerRan` — file verdict applies. The StreamWriter of a connection whose peer reset it before the handler started: no addresses any more.
- L290 `_ResetBeforeTheHandlerRan.__init__` — file verdict applies.
- L293 `_ResetBeforeTheHandlerRan.get_extra_info` — file verdict applies.
- L296 `_ResetBeforeTheHandlerRan.close` — file verdict applies.
- L300 `test_a_connection_that_is_gone_before_its_handler_runs_does_not_keep_a_slot` — inputs boot/cwd/shim/LogFeed · operations `pfb_dns_proxy.Frontend`, `asyncio.run`, `_ResetBeforeTheHandlerRan`, `scenario`, `frontend._tcp_client`, `asyncio.StreamReader` · see C34.
- L304 `test_a_connection_that_is_gone_before_its_handler_runs_does_not_keep_a_slot.scenario` — operations `frontend._tcp_client`, `asyncio.StreamReader`.
- L316 `test_a_dot_client_over_the_cap_is_refused_during_its_handshake_and_sent_no_handshake_bytes` — inputs boot/cwd/shim/LogFeed, DoT fixture, pytest restores patches · operations `monkeypatch.setattr`, `asyncio.run`, `FakeProxyUpstream`, `WatchedFrontend`, `scenario`, `FakeUnbound`, `dot_listener.start` · see C25, C28, C34.
- L321 `test_a_dot_client_over_the_cap_is_refused_during_its_handshake_and_sent_no_handshake_bytes.scenario` — operations `FakeProxyUpstream`, `WatchedFrontend`, `FakeUnbound`, `dot_listener.start`, `_served`, `_handshake_outcome`, `_hello_answer` · see C25, C28.
- L338 `test_a_dot_client_still_in_its_handshake_holds_a_slot` — inputs boot/cwd/shim/LogFeed, DoT fixture · operations `WatchedFrontend`, `asyncio.run`, `dot_listener.start`, `asyncio.wait_for`, `stalled.close`, `scenario`, `asyncio.open_connection` · see C34.
- L339 `test_a_dot_client_still_in_its_handshake_holds_a_slot.scenario` — operations `WatchedFrontend`, `dot_listener.start`, `asyncio.wait_for`, `stalled.close`, `asyncio.open_connection`, `_handshake_outcome`, `frontend.stop`.
- L356 `test_the_default_handshake_deadline_is_10_seconds` — file verdict applies.
- L360 `test_a_dot_client_that_never_sends_a_hello_is_disconnected_at_the_handshake_timeout_and_its_slot_is_freed` — inputs boot/cwd/shim/LogFeed, DoT fixture, pytest restores patches · operations `monkeypatch.setattr`, `WatchedFrontend`, `asyncio.run`, `dot_listener.start`, `asyncio.wait_for`, `writer.close`, `scenario` · see C25, C34.
- L365 `test_a_dot_client_that_never_sends_a_hello_is_disconnected_at_the_handshake_timeout_and_its_slot_is_freed.scenario` — operations `WatchedFrontend`, `dot_listener.start`, `asyncio.wait_for`, `writer.close`, `asyncio.open_connection`, `_until_closed`, `_slot_freed` · see C25.
- L381 `test_a_non_tls_client_is_dropped_without_a_traceback_and_the_next_client_is_served` — inputs boot/cwd/shim/LogFeed, OpenSSL cert, pytest temp files, logging capture, fd capture · operations `caplog.set_level`, `trust.write_bytes`, `asyncio.run`, `WatchedFrontend`, `pfsense_dot.server_context`, `scenario`, `_tracebacks_logged` · see C33, C34.
- L392 `test_a_non_tls_client_is_dropped_without_a_traceback_and_the_next_client_is_served.scenario` — operations `WatchedFrontend`, `pfsense_dot.server_context`, `pfsense_dot.DotSettings`, `serve_dot`, `asyncio.wait_for`, `writer.write`, `writer.close`.
- L415 `_a_real_traceback` — operations `RuntimeError`, `traceback.format_exc`.
- L423 `test_the_traceback_predicate_flags_a_log_that_has_one` — inputs logging capture, fd capture · operations `pytest.mark.parametrize`, `caplog.set_level`, `_a_real_traceback`, `error`, `_tracebacks_logged`, `shim.log_err`, `logging.getLogger`.
- L441 `test_the_traceback_predicate_passes_a_log_without_one` — inputs logging capture, fd capture · operations `caplog.set_level`, `info`, `shim.log_warn`, `_tracebacks_logged`, `logging.getLogger`, `capfd.readouterr`.

#### hang_guard.py

- L19 `hang_guard` — operations `pytest.fixture`, `float`, `signal.signal`, `signal.setitimer`, `os.environ.get`, `TimeoutError` · see C27.
- L22 `hang_guard.on_alarm` — operations `TimeoutError` · see C27.

#### frontend_helpers.py

- L26 `WATCHDOG` — file verdict applies.
- L27 `PROXY_FIXED` — file verdict applies.
- L30 `build_query` — operations `dnswire.Message`, `dnswire.encode`, `dnswire.make_opt`, `dnswire.Question`. A one-question query; `edns` adds an OPT, and `do` adds one with the DNSSEC-OK bit set.
- L45 `_bind_strict` — operations `bound.append`, `pfb_dns_proxy.bind`, `listener.close`. pfb_dns_proxy.bind() on each address; the first ListenError propagates once the ones already bound are closed.
- L58 `serve_plain` — operations `frontend.serve_listeners`, `_bind_strict`. Serve UDP and TCP on each address (port 0 picks one port per address); returns the bound (host, port)s.
- L63 `serve_dot` — operations `frontend.serve_listeners`, `_bind_strict`. Serve DNS over TLS on each address; returns the bound (host, port)s.
- L70 `EDNS_OPTION_EDE` — file verdict applies.
- L71 `UPSTREAM_SOA` — file verdict applies.
- L75 `UpstreamVerdict` — operations `dataclass`. The raw reply an upstream resolver gives for one name, whatever Unbound makes of it on the way to its client: RCODE, the RA and AA header bits, RFC 8914 (info code, extra text) pai
- L87 `_upstream_reply` — operations `join`, `dnswire.encode`, `dnswire.rr_from_text`, `dnswire.Message`, `dnswire.RR`, `text.replace`, `struct.pack`.
- L100 `FakeUnbound` — operations `self.queries.append`, `dnswire.parse`, `self.verdicts.get`, `self.zone.get`, `dnswire.Message`, `dnswire.encode`, `self.answer`. Stands in for Unbound behind the proxy: answers from a table, records every query it is sent. A name in `verdicts` (lower case, trailing dot) is answered with that raw reply instea
- L107 `FakeUnbound.__init__` — file verdict applies.
- L112 `FakeUnbound.answer` — operations `self.queries.append`, `dnswire.parse`, `self.verdicts.get`, `self.zone.get`, `dnswire.Message`, `dnswire.encode`, `question.name.lower`.
- L124 `FakeUnbound.__call__` — operations `self.answer`.
- L128 `FakeAuthoritative` — operations `socket.socket`, `self.sock.bind`, `socket.socketpair`, `threading.Thread`, `self._thread.start`, `self._wake_write.send`, `self._thread.join` · see C13, C31. UDP responder on a loopback port served from a thread (a real Unbound forwards a zone to it). `delay` (seconds, settable between queries) holds each reply back on its own timer, so
- L135 `FakeAuthoritative.__init__` — inputs shared fake or Docker Unbound · operations `socket.socket`, `self.sock.bind`, `socket.socketpair`, `threading.Thread`, `self._thread.start`, `self.sock.getsockname` · see C13, C31.
- L146 `FakeAuthoritative._serve` — operations `selectors.DefaultSelector`, `selector.register`, `selector.select`, `self.sock.recvfrom`, `self.unbound.answer`, `threading.Timer`, `self._timers.append` · see C13, C31.
- L163 `FakeAuthoritative.close` — operations `self._wake_write.send`, `self._thread.join`, `timer.cancel`, `timer.join`, `resource.close` · see C13, C31.
- L173 `split_proxy_header` — operations `struct.unpack`. (PROXYv2 header, the rest) of a buffer that starts with one.
- L179 `FakeProxyUpstream` — operations `asyncio.get_running_loop`, `self._udp.close`, `self._tcp.close`, `asyncio.start_server`, `getsockname`, `loop.create_datagram_endpoint`, `self._tcp.wait_closed` · see C28. UDP+TCP listener on one loopback port that records each PROXYv2 header and answers via FakeUnbound.
- L182 `FakeProxyUpstream.__init__` — inputs shared fake or Docker Unbound · see C28.
- L190 `FakeProxyUpstream.__aenter__` — operations `asyncio.get_running_loop`, `asyncio.start_server`, `getsockname`, `loop.create_datagram_endpoint`, `_UdpUpstream` · see C28.
- L198 `FakeProxyUpstream.__aexit__` — operations `self._udp.close`, `self._tcp.close`, `self._tcp.wait_closed` · see C28.
- L204 `FakeProxyUpstream._tcp_client` — operations `self.headers.append`, `writer.close`, `reader.readexactly`, `self.unbound.answer`, `writer.write`, `struct.unpack`, `writer.drain` · see C28.
- L220 `_UdpUpstream` — operations `split_proxy_header`, `self.owner.headers.append`, `self.transport.sendto`, `self.owner.unbound.answer` · see C28.
- L221 `_UdpUpstream.__init__` — see C28.
- L225 `_UdpUpstream.connection_made` — see C28.
- L228 `_UdpUpstream.datagram_received` — operations `split_proxy_header`, `self.owner.headers.append`, `self.transport.sendto`, `self.owner.unbound.answer` · see C28.
- L235 `_OneReply` — operations `self.result.done`, `self.result.set_result`.
- L236 `_OneReply.__init__` — file verdict applies.
- L239 `_OneReply.datagram_received` — operations `self.result.done`, `self.result.set_result`.
- L244 `udp_exchange` — operations `asyncio.get_running_loop`, `loop.create_future`, `loop.create_datagram_endpoint`, `transport.sendto`, `transport.close`, `_OneReply`, `asyncio.wait_for`. Send one datagram from `source`; return (reply, client socket address). A stuck run fails at the watchdog.
- L260 `tcp_exchange` — operations `asyncio.wait_for`, `writer.write`, `writer.close`, `asyncio.open_connection`, `writer.drain`, `struct.unpack`, `struct.pack`. One length-framed query over a fresh TCP connection from `source`; return (reply, client socket address).
- L275 `udp_concurrent` — operations `asyncio.get_running_loop`, `loop.create_future`, `zip`, `transport.sendto`, `transport.close`, `loop.create_datagram_endpoint`, `asyncio.wait_for` · see C14, C29. One datagram per (source, wire), sent back to back in list order once every socket exists; replies in list order. Nothing awaits between the sends, so the first query is on the wir
- L295 `tcp_concurrent` — operations `zip`, `asyncio.wait_for`, `struct.unpack`, `reader.readexactly`, `writer.write`, `writer.close`, `asyncio.open_connection` · see C14, C29. One length-framed query per (source, wire) on its own connection; all written before any reply is read. The queries are written in list order, but the proxy may service the connect
- L305 `tcp_concurrent.read_reply` — operations `struct.unpack`, `reader.readexactly` · see C14, C29.
- L321 `running_proxy` — operations `subprocess.Popen`, `threading.Timer`, `watchdog.start`, `child.send_signal`, `watchdog.cancel`, `child.wait`, `seen.append` · see C30. The real pfb_dns_proxy.py as a child process, once it says it listens: (child, its first UDP+TCP port). Leaving the block cleanly stops it with SIGTERM and requires exit status 0; 

#### frontend_constants.py

- L11 `REPO_ROOT` — operations `resolve`.
- L12 `SHIPPED_DIR` — file verdict applies.
- L13 `PROTO_DIR` — file verdict applies.
- L15 `DNSBL_IPV4` — file verdict applies.
- L16 `DNSBL_IPV6` — file verdict applies.
- L17 `BLOCKED` — file verdict applies.
- L18 `ALLOWED` — file verdict applies.
- L21 `INI` — file verdict applies.
- L38 `SAFESEARCH_CSV` — file verdict applies.
- L49 `BYPASSED_CLIENT` — file verdict applies.
- L50 `FILTERED_CLIENT` — file verdict applies.
- L51 `GP_BYPASS_INI` — file verdict applies.
- L57 `LogFeed` — operations `__init__`, `threading.Condition`, `append`, `self._cond.notify_all`, `self._cond.wait_for`, `AssertionError`, `done`. The (log file, line) pairs the module tried to write, in order; a test waits on them instead of sleeping.
- L60 `LogFeed.__init__` — operations `__init__`, `threading.Condition`.
- L64 `LogFeed.append` — operations `append`, `self._cond.notify_all`.
- L69 `LogFeed.wait_for` — operations `self._cond.wait_for`, `AssertionError`, `done`. The log once `done(log)` holds; raises with what was seen when it does not within `timeout` (a stuck run).
- L78 `Booted` — file verdict applies.

#### dot_helpers.py

- L20 `REFID` — file verdict applies.
- L23 `free_port` — operations `socket.socket`, `probe.bind`, `probe.getsockname` · see C32.
- L29 `make_certificate` — operations `subprocess.run`, `shutil.which`, `pytest.fail`, `cert.read_bytes`, `key.read_bytes` · see C33. A self-signed certificate valid for `localhost` and 127.0.0.1 as (certificate PEM, private key PEM). The key is plain unless `passphrase` is given: then it is the PKCS#8 encrypted 
- L49 `b64` — operations `decode`, `base64.b64encode`.
- L53 `cert_element` — operations `join`. A config.xml <cert> entry; `crt`/`prv` are the element TEXT (base64), None leaves the element out.
- L62 `ca_element` — file verdict applies.
- L70 `config_xml` — inputs shared fake or Docker Unbound · operations `join`. The relevant slice of a pfSense config.xml: <unbound> DoT settings plus whatever <cert>/<ca> `entries` say.
- L87 `dot_exchange` — operations `ssl.create_default_context`, `asyncio.wait_for`, `writer.write`, `writer.close`, `asyncio.open_connection`, `writer.drain`, `struct.unpack` · see C33. One length-framed query over TLS to `server`, trusting only the certificate PEM at `trust`. Returns (reply, the client's socket address, negotiated TLS version). A stuck run fails 
- L115 `open_dot` — operations `ssl.create_default_context`, `asyncio.wait_for`, `asyncio.open_connection` · see C33. A TLS connection to `server` that stays open, trusting only the certificate PEM at `trust`.

#### conftest.py

- L21 `module_dir` — inputs pytest temp files · operations `mkdir`, `write_text`, `symlink_to`, `json.dumps` · see C20, C34. A module dir shaped like /var/unbound: shipped code (symlinked, byte-identical), ini, manifest, raw feed.
- L38 `booted` — inputs temporary module/config/feed, pytest restores patches · operations `monkeypatch.chdir`, `monkeypatch.setattr`, `pfb_dns_proxy.boot`, `LogFeed`, `pfb_dns_proxy.shutdown`, `log.append`, `Booted` · see C20, C34.
- L54 `safesearch_csv` — inputs temporary module/config/feed · operations `write_text`. Drops pfb_py_ss.txt into the module dir; init_standard() reads it, so it must exist before `booted`.
- L60 `ss_booted` — inputs boot/cwd/shim/LogFeed · see C34. `booted` with the SafeSearch CNAME redirects of SAFESEARCH_CSV loaded.
- L66 `bypass_list` — inputs temporary module/config/feed · operations `ini.write_text`, `ini.read_text`. Adds [GP_Bypass_List] (BYPASSED_CLIENT) to pfb_unbound.ini; init_standard() reads it, so it precedes `booted`.
- L73 `gp_booted` — inputs boot/cwd/shim/LogFeed · see C34. `booted` with BYPASSED_CLIENT on the Group Policy bypass list.
- L79 `forwarding_ini` — inputs temporary module/config/feed · operations `ini.write_text`, `replace`, `ini.read_text`. Sets `forwarding = true` in [MAIN] (the Resolver forwards): init_standard() reads it, so it precedes `booted`.
- L86 `fwd_booted` — inputs boot/cwd/shim/LogFeed · see C34. `booted` with the Resolver in forwarding mode, the only mode in which upstream blocks are detected.
- L92 `certificate` — inputs pytest temp files · operations `pytest.fixture`, `make_certificate`, `tmp_path_factory.mktemp` · see C33. A self-signed localhost certificate as (certificate PEM, private key PEM), made once per test module.

## Outside my lens

- C37 · latent · likely · `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:453`. If observer chmod or transport registration fails after Unix bind, the exception path closes the descriptor but leaves the socket pathname. That can leave a stale runtime artifact until the next startup. The existing suite exercises an ordinary shutdown and a file that blocks bind.

## Not checked

- Test execution and fault injection were outside this static pass. No checkout or product file was changed.
- Unbound container version, pfSense-generated preamble for the named release, live Linux capabilities, and exact runner UID/JUnit IDs were not observed.
- Full SWIG fidelity, OpenSSL UI behaviors, xdist worker assignment, and scheduler-dependent overlap were not independently run. The report marks these assumptions or candidates where they affect verdicts.
- Discovery stayed on the pinned Python scope. Cross-file callers, CI and fixtures were read where they supply an obligation.

