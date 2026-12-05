# Focused review: tests-ui, run 2

Pre-walk file was written and used as a head start only. Own search covered the six Python modules under `src/usr/local/pkg/pfblockerng/dns_proxy/` and every file under `tests/dns_proxy/`. PHP, the rc script and the DNSBL page were read only where a test or an operator-facing claim needed the other side. Nothing was changed in the checkout. No test run.

The Python change has no screen of its own. The thing a person operates is the DNSBL "DNS Proxy" checkbox (and the Resolver settings it rewrites). That page was sampled, not walked through every state; see the walk and "Not checked".

## Candidates

### 1. Unbracketed IPv6 upstream is accepted as a different host and port

- Reach: `supported`. Confidence: `sure`.
- `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:179` (`parse_hostport`); the only caller that rejects garbage is `tests/dns_proxy/test_frontend_e2e.py:384`.
- What is wrong: `rpartition(":")` plus `port.isdigit()` treats the last numeric hextet of an unbracketed IPv6 address as the port. `::1` becomes host `:` and port `1`. `2001:db8::53` becomes host `2001:db8:` and port `53`. `[::1]:5353` is the form the test checks, and it works.
- Scenario: the operator (or the generated rc line, if it ever omits brackets) passes `--upstream ::1` or `--upstream 2001:db8::53`. `parse_args` calls `parse_hostport` and does not exit with a usage error.
- Consequence: the process starts and forwards to the wrong place (or fails later with a connection error) instead of refusing the argument the way `5353`, `host:port` and `127.0.0.1:99999` are refused.
- Reasoning: traced the three-way split. `":"`, `":"`, `"1"` for `::1` satisfies `sep`, `host`, `isdigit` and `0 < port < 65536`. `removeprefix("[")` does not repair a missing bracket. No test feeds an unbracketed IPv6 string.

### 2. CD and AA on replies the proxy builds itself are not pinned

- Reach: `default`. Confidence: `sure` that nothing asserts them; `likely` that dropping them changes what a client keeps.
- `pfb_dns_proxy.py:250` (`_error`) and `:256` (`_answer`). Assertions that mask flags: `tests/dns_proxy/test_frontend_e2e.py:69` and `:98`, `test_safesearch.py:124`, `test_hostile.py:112`.
- What is wrong: `_error` and `_answer` copy the query's CD bit and (for an answer) the module's AA bit, then set QR and RA. Every client-facing assertion masks with `QR|RD|RA` or checks only RD. AA, CD, AD and TC can flip without a failure. The chase test checks RD on the chase query, not CD or AA on the reply the client is given.
- Scenario: a stub sends a blockable name, or a name that ends in SERVFAIL/FORMERR/NXDOMAIN built by the proxy, with CD set. Or the module marks the block answer authoritative.
- Consequence: a client that set CD (do not validate) receives CD clear and can treat an unchecked answer as checked, or the reverse if CD is forced on. A block answer that loses AA is cached and reused as a non-authoritative answer. Both still pass the suite.
- Reasoning: read `_error`/`_answer` and every `flags &` assertion under `tests/dns_proxy/`. DO on the chase query is pinned (`test_safesearch.py:173`); DO on the block reply is only "an OPT exists" (`test_frontend_e2e.py:101`).

### 3. CD is cleared on the message the module sees, and no test sets CD

- Reach: `supported`. Confidence: `suspicion`.
- `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:255` (`DnsMsg.from_message`). Nearest test: `tests/dns_proxy/test_unbound_shim.py:265` and `:288`, which check EDNS removal and CNAME rdata, with flags `QR|RD|RA` and no CD.
- What is wrong: the comment says this matches Unbound's createResponse, which clears CD before the module's MODDONE pass. Nothing constructs an upstream reply with CD set and checks `return_msg.rep.flags` or the module's later decision.
- Scenario: a client query with CD set is forwarded; Unbound's reply still has CD; the module's post-resolution pass (CNAME validation, SafeSearch, DNSSEC-oriented branches) runs on that message.
- Consequence: if the clear is dropped, the module can take a different branch than it does inside Unbound for the same reply, and the client is answered from that branch. If the clear is applied too broadly, a relay that should have stayed byte-for-byte can be rewritten. The byte-for-byte test (`test_frontend_e2e.py:149`) uses a reply that has CD clear, so a CD-only mask is a no-op on it.
- What would settle it: one MODDONE fixture whose upstream flags have CD set, asserting both `return_msg` flags and whether the original bytes are still relayed.

### 4. The proxy never actually listens on IPv6 in any test

- Reach: `default` (the documented listen set is `127.0.0.1` and `::1`). Confidence: `sure` that no test binds an IPv6 socket; `likely` that a broken `bind()` family choice would ship.
- `pfb_dns_proxy.py:204` (`bind`, family is `AF_INET6 if ":" in host`) and `:170` (`proxy_endpoints`). CLI only: `test_frontend_e2e.py:395` stores `"::1"` in the namespace. `proxy_endpoints` is called with hand-built tuples (`test_frontend_e2e.py:346`), never with `getsockname()` from a socket bound to `::1`.
- What is wrong: every `serve_plain` / `serve_dot` / `running_proxy` listen is `127.0.0.1`. The PROXYv2 tests for IPv6 (`test_proxyv2.py`) call `header()` directly.
- Scenario: the rc script passes `--listen ::1` (the help text on the DNSBL page says the Resolver moves to `127.0.0.1` and `::1`). An IPv6 client queries the proxy.
- Consequence: a family mix-up, a refused bind, or a PROXYv2 header built from the wrong address still leaves every test green. IPv4-mapped clients are the same gap: they show up only on a real dual-stack socket.
- Reasoning: searched `tests/dns_proxy` for `::1` as a listen address. The only hits are argument parsing, `proxy_endpoints` tuples, the Unbound clause (Unbound's sockets, not the proxy's), and address constants.

### 5. `--timeout` is parsed and passed, and nothing observes the wait

- Reach: `supported`. Confidence: `sure`.
- `pfb_dns_proxy.py:678` (default 5) and `:741` (`Frontend(..., args.timeout)`). No test argv contains `--timeout`. Waits that tests do shorten are the `Frontend` constructor argument, or `TCP_IDLE_TIMEOUT` / `TLS_HANDSHAKE_TIMEOUT` via monkeypatch.
- What is wrong: the operator-facing knob is not the value the tests change. `test_cli_defaults_match_the_documented_contract` does not even read `args.timeout`.
- Scenario: `--timeout 30` on a quiet upstream, or `--timeout 0`.
- Consequence: `serve()` can ignore the flag and still SERVFAIL at 5 seconds, or accept a zero/negative timeout and fail immediately, and the suite stays green. The in-process timeout tests keep passing because they pass the float themselves.

### 6. Compressed NS and PTR rdata are never parsed

- Reach: `supported`. Confidence: `suspicion`.
- `dnswire.py:61` (`_NAME_LAYOUTS` includes NS, PTR, MX, SOA, CNAME, and the obsolete MD/MF/MB/MG/MR/MINFO). The expansion test is `tests/dns_proxy/test_dnswire.py:75`, which builds CNAME, MX and SOA only.
- What is wrong: removing `TYPE_NS` or `TYPE_PTR` from the dict leaves those rdata compressed. `encode` writes rdata through unchanged. A reply the module then rewrites is serialised with pointers that referred to the original packet.
- Scenario: Unbound returns a referral (NS in authority) or a PTR whose name is a compression pointer; the module's MODDONE pass replaces or extends the message, so the proxy does not take the byte-for-byte relay.
- Consequence: the client is given an NS or PTR whose name is a pointer into the wrong bytes, or the module mis-reads the target and blocks or allows the wrong name. CNAME/MX/SOA tests still pass.
- What would settle it: one packet with a compressed NS and one with a compressed PTR, asserting the expanded owner, the same way the CNAME case does.

### 7. A fresh upstream TCP failure is not distinguished from an idle reconnect

- Reach: `default`. Confidence: `sure` that the second policy is untested.
- `pfb_dns_proxy.py:643` (`_TcpUpstream.__call__`: two attempts, but `if not reused: return None`). The only exercise is `tests/dns_proxy/test_hostile.py:279`, where the fake answers once and closes, and the second query on the same client connection succeeds.
- What is wrong: the comment says a connection Unbound closed while idle gets one new try and nothing else does. Nothing fails a first `open_connection` (upstream down, refused, timeout) and checks there is exactly one attempt. Nothing fails the second attempt and checks for SERVFAIL rather than a hang or a stale reply.
- Scenario: Unbound is not accepting, or it accepts and then resets the first query on a new connection. Separately: the idle reconnect itself fails.
- Consequence: a retry on every failure doubles load into a dead Unbound, or a missing retry turns a single idle close into SERVFAIL, or a failed second attempt surfaces as a dropped TCP connection instead of SERVFAIL. The idle-success test still passes.

### 8. An unparseable reply to a SafeSearch chase is not a case

- Reach: `supported`. Confidence: `suspicion`.
- `pfb_dns_proxy.py:401` (`dnswire.parse(wire).answers` inside `_chase_cname`). The unparseable-reply test is `test_frontend_e2e.py:248`, which hits the parse in `resolve` at line 365, not the chase.
- What is wrong: both parses sit in the same `except Exception` today, so a garbage chase currently becomes SERVFAIL. A change that parses the chase outside that handler, or that treats `WireError` as success with empty answers, is not what `test_unparseable_unbound_reply_gives_servfail` runs. `TargetTroubles` covers silence, SERVFAIL, NXDOMAIN and NODATA (`test_safesearch.py:198`), all of which parse.
- Scenario: the chase query is sent, Unbound answers with a short or corrupt datagram.
- Consequence: the UDP task logs "query task failed" and the client gets silence, or the TCP client connection dies, instead of a SERVFAIL. The existing garbage test still passes.
- What would settle it: a chase whose second upstream datagram is `b"\x00\x01"`, asserting rcode SERVFAIL and a live connection.

### 9. "Retried" upstream signatures allow a single log line

- Reach: `supported`. Confidence: `sure` about the assertion; `likely` that a lost retry is invisible.
- `tests/dns_proxy/test_integration_unbound.py:502` (`Signature.retried`) and `:589`.
- What is wrong: after `set(rows)` collapses duplicates, the test requires `len(rows) == 1` only when `retried` is false. For `ede15-refused` and `ede15-servfail` (`retried=True`) any positive count matches, including one. The comment says the callback fires and logs per try.
- Scenario: Unbound stops retrying SERVFAIL/REFUSED, or the observer drops the second datagram, or the proxy dedupes reports.
- Consequence: the suite still reports that those signatures are logged "as the module logs them inside Unbound", which is the property the test exists to hold. A one-line log is a pass.

### 10. Host-port integration tests race under the default pytest invocation

- Reach: `default` (project `addopts` is `-n auto`). Confidence: `likely`.
- `pyproject.toml:112`. `tests/dns_proxy/test_integration_unbound.py:149` (`_free_port`: bind `127.0.0.1:0`, close, return the number) and `:189` (`docker run --network host` later binds that port). Same helper in `dot_helpers.py:23`, used when a DoT port must be chosen before the listener exists. `test_unbound_clause_shape.py` and the integration module both `docker build -t pfb-dns-frontend-unbound:trixie-py` when the tag is missing.
- What is wrong: the port is free only at the probe. xdist's default `load` scheduling gives the module's tests to more than one worker; each worker's module-scoped fixture probes a port and starts a host-network container. Two workers can be handed the same port. Two workers can also `docker build` the same tag at once.
- Scenario: `uv run pytest` on a multi-core runner, the integration tests collected on two workers, Unbound's listen port colliding or the image build colliding.
- Consequence: a correct tree fails with "cannot start Unbound" or a broken image, which reads as a product failure. The tests do not skip when Docker is missing; they fail. A flake is therefore a red gate, not a skip.
- What would settle it: run the two modules under `-n 2` in a loop and see a port collision, or confirm the workers never share the module (they can: `load` is per test).

### 11. The no-module real drop is skipped on CI and is not allowlisted

- Reach: `default`. Confidence: `sure`.
- `tests/dns_proxy/test_privilege_drop.py:34` (`NEEDS_ROOT` when `geteuid() != 0`) and `:254` (`test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir`, parametrized `nobody` and `root`). Allowlist: `tests/skip-allowlist.txt:79-81` names only `test_the_real_process_serves_as_the_named_user_and_its_files_belong_to_that_user`. The pytest job is `uv run pytest` without sudo (`.github/workflows/test.yml:158`), then `scripts/check_skip_allowlist.py` fails the job on any skip whose id is absent.
- What is wrong: on the uid CI actually uses, both no-module cases skip. Their JUnit ids are not in the allowlist. The sibling with-module cases are listed, so this is not a blanket "root tests are omitted"; these two lines were not added.
- Scenario: the default pytest job on the Ubuntu runner.
- Consequence: the skip gate fails the job even when the proxy is fine. The verdict of the pipeline is "failed" for a skip the suite itself defined. The with-module real drop (uid, gid, empty groups, file owner) is allowlisted and therefore never executed on that job either; a drop that only looks right under the `os.setuid` monkeypatch (`test_privilege_drop.py:85`) still ships. That second gap is the one the allowlist comment already accepts. The no-module pair is the one that makes the gate red.

### Closing row (no separate consequence beyond "nothing would fail")

- `init_standard` returning false (`pfb_dns_proxy.py:121`) is not a case; import failure is (`test_unbound_shim.py:346`).
- A zero-length TCP length prefix is not a case (`pfb_dns_proxy.py:539`).
- DNAME rdata is not in `_NAME_LAYOUTS` (`dnswire.py:61`); SRV is explicitly left unexpanded (`test_dnswire.py:89`).
- `tests/dns_proxy/conftest.py:17` inserts `dns_proxy/` at the front of `sys.path` for the rest of the process. No later test imports `dnswire` / `proxyv2` / `unbound_shim` today.
- `test_hostile.py:146` waits until four replies and then sleeps `0.3s` again. A stall that delivers the ten datagrams after the first timeouts would fail a correct run; I could not show that the opposite (a drop that does not drop) can pass.

## Walk

Places are the decisions and the test code that claims to pin them. "Sound" means I read the code the conclusion rests on.

### Codec (`dnswire.py`, `test_dnswire.py`)

- Header, question, truncation, pointer loops, reserved label bits, 255-octet names, trailing junk, OPT/DO, `rr_from_text` for A/AAAA/CNAME/TXT/SOA and the rejects (MX, bad class, bad TTL). Sound against the hand-built packets. The truncation parametrize uses the full header counts, so a short prefix cannot parse as a smaller message.
- `_response()` is built with `encode`, then the test re-encodes the parse and expects the same bytes. The pointer-byte counts and the A/CNAME/TXT/SOA rdata asserts are hand-written, so that part is not graded only against itself. The round-trip line would not catch an encode/parse pair that agrees with itself and disagrees with a hand-built response.
- NS, PTR and the obsolete name types: see candidate 6. DNAME: closing row.

### PROXYv2 (`proxyv2.py`, `test_proxyv2.py`)

- Signature, v4/v6, TCP/UDP, length, mixed family, non-address. Compared with literals in the test file. Sound for the builder. The header is also checked on the wire in the e2e listener tests, for IPv4 only (candidate 4).

### Shim (`unbound_shim.py`, `test_unbound_shim.py`)

- Injected names vs `pfb_unbound.py`'s TYPE_CHECKING import and vs `stubs/python/unboundmodule.py` integer constants. Sound as a contract with those two files, not with Unbound's C headers. I did not open the Unbound sources.
- Callbacks, a raising callback logged and swallowed, cache calls retaining nothing, rrset grouping, RRSIG attached to the covered type, EDNS stripped, OPT not an rrset, install/uninstall restoring builtins and `sys.path`. Sound for what those tests set up.
- CD cleared in `from_message`: candidate 3. AA on `DNSMessage.set_return_msg` is pinned (`test_unbound_shim.py:257`); AA on the bytes `_answer` sends is not (candidate 2).

### DoT settings (`pfsense_dot.py`, `test_dot.py`, `dot_helpers.py`)

- Port fallback, missing cert, bad base64, CA chain order, a loop that stops, `enablessl` ignored, missing file, malformed XML. Sound.
- Temp dir mode 0700 and key files 0600 are observed inside `load_cert_chain`, and the directory is gone after success and after a failed load (garbage key and encrypted key). The failure spy lists the temp directory's name, not the files inside it; the success spy is the one that checks modes. Cleanup of the directory is still asserted (`scratch.iterdir() == []`).
- Encrypted key: the real process is started with stdin open and a watchdog, and the test requires one stderr line containing "passphrase" and a plain DNS answer. I read that test through the process exit. Sound for "no prompt, plain DNS stays up".
- `make_certificate` fails the test if `openssl` is absent. That is a hard dependency of every DoT test, including the module-scoped `certificate` fixture.

### Observer script and report parser (`pfb_upstream_observer.py`, `test_upstream_observer.py`)

- Register only `query_response`; pass-through `operate` for NEW/PASS/MODDONE and ERROR otherwise; socket name matches `OBSERVER_SOCKET`; send is non-blocking; a missing listener and a raising describe path do not fail the callback. Sound against the script as loaded with the shim's names stuffed in its globals. That is not pythonmod's injector; the test states the difference and only checks this script's own calls.
- Report caps (qname, qtype, flags, client, option count, hex length), one warning then silence, empty client logged as `127.0.0.1`, ordinary reply not an upstream block, forwarding required. Sound. The boolean-qtype case pins `_is_u16`'s rejection of `bool`, which also covers flags.
- Socket mode 0600, unlink on `stop`, replace a stale socket, refuse to unlink a regular file, serve anyway when the path is a file. Sound for the state after `serve_observer` returns. The window between `bind` and `chmod` is not observed.
- `test_what_the_observer_sends_over_the_socket_is_logged_by_the_proxy` runs both ends in one process with the module dir as cwd. Sound for the relative socket name.

### Frontend decisions (`pfb_dns_proxy.py` `resolve` / chase / listeners, `test_frontend_e2e.py`, `test_safesearch.py`, `test_no_module.py`, `test_hostile.py`)

- QR or short header dropped; opcode non-zero forwarded unparsed; qdcount != 1 or more than 8 other RRs is a 12-byte FORMERR; `WireError` is FORMERR; no module relays bytes and turns silence into SERVFAIL; module exception, `MODULE_ERROR`, empty FINISHED, and RESTART_NEXT without a CNAME are SERVFAIL; NXDOMAIN rcode becomes a bare NXDOMAIN; unchanged upstream bytes are relayed, including an uncompressed owner and an EDE the encoder would not emit; REFUSED without a question is relayed and logged; block answer does not call the fake; CNAME chain to a listed name is rewritten; noAAAA and python_control TXT round-trip; logging uses the client address. Sound for those inputs.
- SafeSearch: chase order, www name, EDNS/DO copied onto the chase query, baked v4/v6, no baked address leaves the CNAME, trap target is the block VIP, one extra restart is SERVFAIL, chase and original query share one PROXYv2 header on UDP (two headers) and one TCP connection (one header). Sound. Silence during the chase is `silent.example.` via `TargetTroubles.__call__` returning None. Unparseable chase: candidate 8.
- UDP reply id: a wrong id, an empty datagram and a one-byte datagram are ignored until the matching id; only those give SERVFAIL after 0.3s. Sound. The catcher compares `data[:2]` to the query id (`pfb_dns_proxy.py:605`).
- UDP in-flight cap and the one log line, with and without a module. The no-module test waits on the log line before asserting `udp_inflight == 1`. The with-module test sleeps. See the closing row.
- Descriptor exhaustion: the patched `create_datagram_endpoint` raises only for `remote_addr == ("127.0.0.1", 9)`, which is the upstream, not the client socket. One warning, no error log, SERVFAIL. Sound for that patch. It is not a real `EMFILE`.
- TCP idle reconnect: candidate 7. TCP client that never drains: the server-side `drain` is patched to sleep, and the test's success is "the read of the remainder finishes before the watchdog". It does not assert the client was closed for the idle reason rather than for `stop()`. A server that never closes fails the watchdog, so a total hang is caught. A close for the wrong reason still passes.
- qclass 3 reaches `operate`. Sound. Pointer past 14 bits is not a compression target. Sound (`encode` skips `seen` when `len(out) >= 0x4000`, and the test parses the result).
- `proxy_endpoints` mapped v6, family mismatch, scope id. Sound for the pure function (candidate 4 for a real socket).
- `parse_hostport` brackets and the three rejects. Candidate 1 for unbracketed v6.
- CLI defaults for listen/port/upstream/module-dir/dot/config path/user/no-module. `--timeout` not read: candidate 5.
- Shutdown restores stderr. `ensure_stderr_sink` installs a handler on `__stderr__` when `LOG_DIR` is not writable, and does nothing when it is. Sound.
- Boot failure path for `init_standard` returning false: closing row.

### Caps and DoT handshake (`test_connection_limits.py`)

- Cap shared by TCP and DoT, one log line per burst, a new burst after drain logs again, a client inside the cap still answered, a slot freed after idle is reusable, UDP not limited by `max_tcp_clients=0`, a writer with no peername does not stay in `_clients`. Sound. `WatchedFrontend` records handler exit, and `_turned_away` waits for that, so the "slot freed" event for a rejected client is the reject handler finishing, which matches the code (the cap check happens before `_clients.add`).
- DoT over the cap: handshake does not complete and a bare ClientHello is answered with no bytes. A TCP connection that never sends a ClientHello holds the only slot. Handshake deadline default is the constant 10; the behaviour test sets it to 0.2. Same pattern as the idle timeout (constant pinned, behaviour tested only with the constant monkeypatched). That pins the constant, not that `serve()` uses it. It does use the global. Sound.
- Non-TLS bytes on the DoT port produce no traceback in the log or stderr, and the next DoT client is served. The predicate is itself tested with a real traceback, so an empty assertion is not vacuous. Sound.
- I did not compare `ssl_handshake_timeout` with the asyncio default beyond the comment in the source.

### Listen errors (`test_listen_errors.py`)

- `busy_port` listens on `127.0.0.2` only, so `127.0.0.1` on that port can still bind. Skip one address, skip it in either list position, DoT skip one address, DoT that binds nowhere leaves plain DNS, bad certref is one error line, nothing bound exits 1 and does not boot (the in-process test and a real process). Sound on Linux with `ip_nonlocal_bind` left at 0. I did not check that sysctl. `203.0.113.9` is TEST-NET-3; if the host has that address, the "not on this box" case fails for a reason other than the product.

### Privilege drop (`test_privilege_drop.py`)

- Order with the monkeypatch: TLS context, both binds, `setgroups([])`, `setgid`, `setuid`, then boot, and the no-module order omits boot. Unknown and empty user exit 1 before bind, in-process and as a real process. A refused `setgroups`/`setgid`/`setuid` exits 1 and does not boot. Sound for the patched calls.
- Real uid/gid/groups and file owner: only when euid is 0, and the no-module pair is missing from the allowlist (candidate 11). The module dir is `mkdtemp` mode 0777 and removed in `finally`, including on assertion failure. A kill -9 of the test process would leave it. The alarm raises in-process, so `finally` still runs.

### Real Unbound (`test_integration_unbound.py`, `test_unbound_clause_shape.py`)

- Docker is a failure, not a skip, when the binary or the daemon is missing. Container name is a uuid. `finally` always `docker rm -f` and closes the authoritative thread, including when startup fails after the container exists. The probe failure before `run` closes the authoritative socket. Sound for cleanup on the paths I read.
- Blocked name not in the Unbound log; allowed name carries Unbound's answer and the client address; a refused client subnet; CNAME to a listed name; SafeSearch chase and baked address; DoT client address in the log; no-module still forwards and logs the client; two clients at once, one on the group-policy bypass list, each gets its own answer (UDP and TCP). The bypass list is only pinned here, against a real Unbound. That is a pin, and it does not run unless Docker starts.
- Upstream signatures: the table is large and the non-retried rows require exactly one log line. Candidate 9 for the retried ones. The "Unbound hides EDE and clears AA / sets RA" test uses the non-observer container, so it really is the rewritten reply. Sound.
- Port and image races: candidate 10.
- Clause text is read from `DnsProxyResolverMoveTest.php`'s `BLOCK` constant, not copied. Sockets are read from the container's `/proc/net`, little-endian loopback. I checked the hex against little-endian `/proc/net` layout (`127.0.0.1` → `0100007F`, `::1` → the last word `01000000`). A big-endian kernel would not match. The project runs these tests on Linux CI, which is little-endian. The "only these sockets" equality can fail if Unbound binds an extra loopback UDP socket; the without-clause test uses a subset compare, the with-clause test does not. I did not run it.

### Fixtures and the alarm (`conftest.py`, `frontend_helpers.py`, `frontend_constants.py`, `hang_guard.py`)

- `booted` chdirs, restores stderr via monkeypatch, shuts the module down in `finally`. `ss_booted` / `gp_booted` / `fwd_booted` write ini or the SafeSearch file before boot, because `init_standard` reads them. Sound.
- `cache_calls` replaces `builtins.storeQueryInCache` after install. `uninstall` restores the pre-install builtins (the name was absent, so it is deleted). Teardown order is the fixture's dependency, so `booted`'s shutdown runs after the test. I do not see a leak into the next test.
- `FakeUnbound` parses every datagram it is given. A test that forwards a non-packet at it would throw from the fake, not from the proxy. The opcode test uses a hand-built NOTIFY that still parses. `FakeProxyUpstream(silent=True)` suppresses UDP replies only; TCP still answers. The flood tests use UDP.
- `running_proxy` SIGTERMs on a clean exit and requires status 0, and kills in `finally` if still alive. The listen regex only needs `127.0.0.1:<port>` somewhere in stderr. A proxy that listened only on `::1` would fail the helper. That matches candidate 4: the helper cannot start the case that is missing.
- `hang_guard` is an `ITIMER_REAL` of `PFB_TEST_TIMEOUT` (default 60) around the test and function-scoped fixtures. It does not cover module-scoped Docker setup; the image build has its own 900s subprocess timeout. The nested pytest in `test_hostile.py:243` sets the timeout to 1 and expects return code 1 and the message on stdout. I did not run it. A child inherits the parent's interval timer across `fork`/`exec` but exec resets the handler to default; the child's plugin then replaces the timer. That is consistent with the test passing. I did not confirm the message is on stdout rather than stderr for this pytest.
- `sys.path` insert: closing row.

### Operator surface (sampled)

- The DNSBL checkbox `pfb_dns_proxy` is below Group Policy. Help text names experimental, localhost, ports 5353 and 5354, TLS off, the custom-options markers, restore on disable/removal, the firewall's own lookups, and HA. `tests/smoke/ui/test_render_smoke.py:1994` asserts those needles and the checkbox order. It does not submit the form.
- `pfb_dns_proxy_resolver` refuses a Listen Port of 5353 or 5354 with `file_notice` (`pfblockerng.inc` `pfb_dns_proxy_refuse`). `tests/php/DnsProxyConfigLockTest.php` and `DnsProxyResolverMoveTest.php` drive that function and the notice list. I did not open the DNSBL POST handler or reload the page after a failed save, so I did not check that the checkbox the operator still sees matches the snapshot that was not written.
- Registry default is off, sync `local` (`pfblockerng_extra.inc` `dnsbl/pfb_dns_proxy`). I read the entry. I did not walk the wizard, the Status > Services row, or the widget oracle.

## Outside my area

- PHP move/restore, the rc script's `daemon -r` line, and the HA sync flag are pinned by PHP tests I only sampled. I did not look for a defect past the notice and the listen-address helper.
- Whether Unbound 1.26.1 actually retries SERVFAIL is the assumption behind candidate 9; I did not read Unbound's iterator.

## Not checked

- A live submit of the DNSBL form, the page after a failed save, and the page after the Resolver is edited elsewhere.
- `tests/smoke/test_smoke_dns_proxy.py`, `tests/php/WwwGroupAGatewayTest.php`, `PfbWidgetOracleTest.php`, the wizard include, and the shell chroot spec named in the pre-walk. I did not open them.
- Unbound's pythonmod source, so shim constants are checked against the repo stub only.
- `net.ipv4.ip_nonlocal_bind` and a big-endian `/proc/net`.
- Running any test. The port-race and the alarm-message-on-stdout claims are from reading the code.
