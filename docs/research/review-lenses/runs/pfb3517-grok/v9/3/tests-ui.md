# Focused review: tests-ui, run 3

Python DNS proxy and `tests/dns_proxy/` only. The proxy has no screen, form, or interactive prompt. What a person operates on this side is the non-interactive CLI and the lines it prints. The DNSBL page is outside the brief's Python scope and was not walked.

Pre-walk: `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/out9-grok/3/prewalk-tests-ui.md` (Composer 2.5 fast mode; `composer-2.5-fast` is not an advertised model id). Used as a head start. The PHP, smoke, and UI files it names were not opened.

Suite was not executed.

## Candidates

### 1. Synthesized replies: CD, AA, and RA-when-RD-is-clear are not pinned

- Reach: `default`. Confidence: `sure`.
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:252` (`_error`) and `:258` (`_answer`).
- Tests that look at flags: `tests/dns_proxy/test_frontend_e2e.py:65` (QR|RD|RA on a default RD query), `:95` (RD clear only because the query was built with `rd=False`), `tests/dns_proxy/test_safesearch.py:124` (same three bits). Nothing in `tests/dns_proxy/` mentions `dnswire.CD` or sets the CD bit. AA on a proxy-built reply is not asserted (the AA check in `test_integration_unbound.py` is on a byte-for-byte Unbound reply).
- Scenario: a client sends a query with CD set; the module's replacement message has AA set; or the client sends RD clear and the reply's RA bit is what matters.
- Consequence: the copy of CD from the query, the copy of AA from the module message, and "RA is set even when the client did not set RD" can each be removed and every current assertion still passes. A stub that sent CD=1 (it will validate, or it matches the bit) gets CD clear on every name the proxy answers itself: a block, a FORMERR, a SERVFAIL, a SafeSearch answer.
- RD itself is pinned in both directions by the pair of block tests. This row is the bits those tests do not look at.

### 2. No test binds an IPv6 listen address

- Reach: `supported`. Confidence: `sure` of the gap. The Linux-versus-FreeBSD UDP default is from CPython's `socket.create_server` (`dualstack_ipv6=False` sets `IPV6_V6ONLY=1`, `socket.py` around the `has_ipv6` branch) and from the UDP socket in this file not setting the option; the numeric default was not read off a live socket (sandbox refused `AF_INET6`).
- Where: `pfb_dns_proxy.py:210` (family is `AF_INET6` iff `":" in host`) and `:217` (UDP `socket()` + `bind`, no `IPV6_V6ONLY`). TCP goes through `socket.create_server`, which forces v6-only.
- Tests: `--listen ::1` is only parsed (`test_frontend_e2e.py:395`). `proxy_endpoints` is unit-tested with v6 literals. Nothing calls `bind("::1", ...)` or exchanges a packet on an IPv6 socket.
- Scenario: the service listens on `::1` (the rc script adds it next to `127.0.0.1`). A client asks over IPv6. Separately, someone passes `--listen ::`.
- Consequence: IPv6 serving can break (wrong family, bind failure, no reply) and the suite stays green, because every real socket test uses `127.0.0.1`. On a platform whose UDP default is dual-stack (Linux, where CI runs), a UDP listener on `::` also accepts IPv4-mapped clients while the TCP listener on the same address does not. pfSense is FreeBSD, where the UDP default is typically v6-only, so the suite cannot see that split.

### 3. A SafeSearch chase whose reply is not a DNS message is not distinguished from "no address"

- Reach: `supported` (SafeSearch redirect on, Unbound returns garbage for the target). Confidence: `sure`.
- Where: `pfb_dns_proxy.py:401`. `answers = [] if wire is None else dnswire.parse(wire).answers`. `WireError` is not caught here; it escapes to `resolve`'s `except Exception` (`:377`) and becomes SERVFAIL. Silence (`None`), NODATA, NXDOMAIN, and a parseable SERVFAIL are the other path: empty answers, then the module's baked address.
- Tests: `test_safesearch.py:199` `test_a_chase_without_an_address` covers `silent.example.` (`TargetTroubles` returns `None`), plus nodata, nx, and a parseable SERVFAIL. Nothing feeds the chase non-DNS bytes. `test_unparseable_unbound_reply_gives_servfail` is the first hop only.
- Scenario: the client's name is a SafeSearch CNAME, the first query is fine, the chase reply is `b"\x00\x01"` or any other `WireError`.
- Consequence: if that parse is swallowed and treated like silence, the client is given the module's baked address instead of SERVFAIL, and no test fails. The code comment says an unparseable chase is a SERVFAIL; only the first-hop case is what a test would notice.

### 4. Non-query opcodes sit outside the failure handling queries get

- Reach: `supported` (NOTIFY, UPDATE, STATUS, any opcode other than QUERY). Confidence: `sure`.
- Where: `pfb_dns_proxy.py:337`. This `return await forward(wire)` is before the `try` at `:357`.
- Tests: `test_frontend_e2e.py:192` sends one well-formed NOTIFY and a forward that returns `b"canned"`.
- Scenario: opcode is not QUERY, and Unbound says nothing (`forward` returns `None`), or `forward` raises.
- Consequence: silence is a drop (the client waits out its own timeout) rather than the SERVFAIL a normal query gets for the same silence. An exception leaves `resolve` and becomes a failed UDP task or a failed TCP handler, not a SERVFAIL. Changing either of those to match the query path, or breaking the bypass so a NOTIFY is parsed and FORMERR'd, is invisible to the one test, because that test uses a successful canned reply and a packet that already has one question.

### 5. A TCP client that stops reading is disconnected by an uncaught TimeoutError

- Reach: `default`. Confidence: `sure` of the control flow. What asyncio prints ("Task exception was never retrieved" or similar) was not executed; that wording is the part to settle.
- Where: `pfb_dns_proxy.py:546`. `await asyncio.wait_for(writer.drain(), TCP_IDLE_TIMEOUT)` is outside the `except (IncompleteReadError, TimeoutError, OSError)` that wraps the read (`:541`). The outer `except` (`:547`) is `OSError` only. `TimeoutError` is not an `OSError`.
- Tests: `test_hostile.py:209` `test_a_tcp_client_that_stops_reading_loses_its_connection` stubs `drain` to sleep and asserts the client sees EOF. It does not look at logs. The traceback predicate in `test_connection_limits.py` is not applied to this path. The idle-without-sending path is the inner `except` and is clean.
- Scenario: a TCP (or, same function, DoT-after-handshake) client receives a reply and never reads it, so `drain` hits `TCP_IDLE_TIMEOUT`.
- Consequence: the connection does close, and the handler then raises. The process logs an unhandled timeout for a case the comment calls a normal drop. The test that exists for this case stays green.

### 6. FORMERR after a parse error is not pinned as header-only

- Reach: `hostile`. Confidence: `sure`.
- Where: `pfb_dns_proxy.py:341`. A `WireError` builds `_error` from a header-only `Message`. The count checks just above are a different return, and those are pinned.
- Tests: `test_hostile.py:106` asserts `len(reply) == 12` for qdcount ≠ 1, for more than 8 other records, and for the question bombs. `test_frontend_e2e.py:214` `test_query_with_a_broken_question` (header plus `b"\xc0"`) asserts `rcode == 1` and nothing else. `test_no_module.py` has the same shape for "no question".
- Scenario: a query with qdcount 1 whose question is truncated or whose compression pointer is illegal.
- Consequence: this FORMERR can start echoing the broken question (the amplification the 12-byte asserts exist to forbid) and the parse-error tests still pass. The comment at `:332` says every FORMERR is header-only; only the count-based FORMERRs are what a test measures.

### 7. The UDP size on a proxy-built OPT is not pinned

- Reach: `default`. Confidence: `sure`.
- Where: `dnswire.py:123` `make_opt(udp_size: int = 1232)`, called as `make_opt(do=...)` from `pfb_dns_proxy.py:247`.
- Tests: `test_dnswire.py:109` passes `1232` in, so it does not pin the default. `test_block_answer_keeps_the_client_case_clears_rd_and_echoes_edns` checks that an OPT exists. `test_the_chase_carries_the_clients_dnssec_ok_bit_or_no_opt_at_all` checks the DO bit and not `rclass`. No test sends an extra EDNS option on a query the proxy answers itself and asserts the option is absent (the byte-for-byte relay test covers the path where the module does not replace the message).
- Scenario: a block, SERVFAIL, FORMERR, or SafeSearch chase. The OPT the proxy writes advertises a buffer size and carries nothing but the DO bit.
- Consequence: that advertised size can become 512 or 4096, and a client EDNS option can start being copied onto a synthesized reply, without a failing assertion. Chase queries and block answers in the suite are small A/AAAA records, so a size that truncates a real answer would not show up.

### 8. Boot failure and a raising deinit are not cleaned up by any test

- Reach: `supported`. Confidence: `sure` nothing calls these paths (search for `init_standard() failed` and `deinit` under `tests/dns_proxy/` found no test).
- Where: `pfb_dns_proxy.py:120` (if `init_standard` returns false or raises: `uninstall`, restore `sys.stderr`, reraise) and `:130` (`deinit` inside `try`/`finally` that still uninstalls).
- Tests: `test_shutdown_gives_back_the_stderr_init_standard_replaced` is the success path. `test_install_failure_leaves_nothing_behind` is `shim.install` of a missing file, which uninstalls inside the shim, before `boot`'s `try`.
- Scenario: `pfb_unbound.init_standard` returns false, or `deinit` raises while the process is stopping.
- Consequence: dropping the `except`/`finally` leaves the Unbound names installed on `builtins`, the working directory changed, and `sys.stderr` pointing at the logger that recurses when `/var/log/pfblockerng` is missing. The next log line or the next test in the same process dies that way, and no dns_proxy test goes red. `tests/conftest.py` has already put the stub module on `builtins` for the whole suite, so a leaked shim also replaces that stub for every later test in the worker.

### 9. Two root-only skips are missing from the skip allowlist

- Reach: `default` (the pytest job in `.github/workflows/test.yml` runs `uv run pytest` with no sudo). Confidence: `sure` of the mismatch. A live runner was not watched; the workflow file does not elevate, and `os.geteuid() != 0` is the skip.
- Where: `tests/dns_proxy/test_privilege_drop.py:254` `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir` parametrized `[nobody]` and `[root]`, both under `NEEDS_ROOT` (`:34`). `tests/skip-allowlist.txt:80` lists only the with-module pair. `scripts/check_skip_allowlist.py:91` builds `pytest:<classname>::<name>` and exits 1 on an unlisted skip (`test.yml` runs that gate on the junit file).
- Scenario: pytest on a non-root agent, which is the CI job. Both no-module cases skip. The with-module cases are allowlisted and do not fail the gate.
- Consequence: the skip-allowlist step fails the pytest job. The red result is the missing lines, not a proxy failure. The sibling test was listed; these two were not.

### 10. Default pytest is `-n auto`, and the Docker tests publish one host port then bind it later

- Reach: `default`. Confidence: `likely`.
- Where: `pyproject.toml` `addopts` includes `-n auto`, and `test.yml` does not override it. `tests/dns_proxy/test_integration_unbound.py:149` `_free_port` binds `127.0.0.1:0`, closes, and returns the number; `:183` then starts Unbound with `--network host` on that port. The same helper's image tag `pfb-dns-frontend-unbound:trixie-py` is built by `test_unbound_clause_shape.py` when `docker image inspect` fails. `FakeAuthoritative` (`frontend_helpers.py:139`) also binds `:0`, but it keeps the socket, so that one is not this race.
- Scenario: several xdist workers on a cold runner. Two workers draw the same ephemeral port after both have closed the probe. Two workers both see the image missing and `docker build -t` the same tag.
- Consequence: the integration tests fail or answer against another worker's Unbound, with the proxy behaving. A cold job can also fail the image build. The tests say a missing Docker daemon is a failure on purpose; this is the parallel case on top of that, and it is how CI invokes pytest.

### 11. The compression-pointer cap is not pinned at 127

- Reach: `hostile`. Confidence: `sure`.
- Where: `dnswire.py:77` `_MAX_HOPS = 127`.
- Tests: `test_hostile.py:89` rejects a chain of 200, `:96` accepts a chain of 100.
- Scenario: a name carried by 101 to 199 compression pointers.
- Consequence: the cap can sit anywhere in 101..199 and both tests pass. A chain the comment says is still a name (up to 127) can start raising `WireError`, or a hostile chain can be allowed to run almost twice as long, with the 200-pointer timing test still green.

## Closing row

Gaps with a thinner consequence, one line each:

- Observer report: empty `qname` is rejected (`0 < len`) and a qname of exactly `MAX_REPORT_QNAME` (1024) is accepted; tests cover 1025 and not those two (`test_upstream_observer.py` `MALFORMED`). An empty name could be logged, or a 1024-character name dropped, without a red test.
- `_ReplyCatcher.error_received` turns a socket error into no reply (`pfb_dns_proxy.py:608`). Tests cover a short or wrong-id datagram, not `error_received`. A client would see SERVFAIL either way if this started returning the error bytes; the distinct part is that the error is swallowed.
- `tests/dns_proxy/conftest.py:17` inserts the proxy directory at `sys.path[0]` for the whole worker, and `tests/conftest.py` inserts the stub and package directories before that. No other test imports `dnswire`, `proxyv2`, `unbound_shim`, or `pfsense_dot`. A later test that imported one of those names would get the proxy's module.
- The real `setuid`/`/proc` proof is skipped unless euid is 0. The order of `setgroups`/`setgid`/`setuid` is pinned with mocks that do not call the kernel (`test_privilege_drop.py:48`). A drop that calls the three functions and does not actually change credentials is invisible on the default run. That is what the allowlist comment says; it is still the only credential proof.

## Walk

The Python tree has no view. CLI defaults, unknown-user stderr, listen-skip lines, and the DoT "plain DNS only" line are asserted by tests I read. No condition of a screen was available to mis-draw.

`resolve` header gates (`pfb_dns_proxy.py:334`). QR or a short packet returns `None` (pinned, including a truncated QR). Non-zero opcode forwards the raw bytes (happy path only; candidate 4). qdcount ≠ 1 or more than 8 other RRs is a 12-byte FORMERR (pinned, including the 8-versus-9 boundary and the timing bound). `WireError` is FORMERR but not length-checked (candidate 6). No-module and with-module share this prefix; the no-module tests repeat the short-packet and empty-question cases.

`resolve` module path and `_send`. Wait-module, relay-when-unchanged (including a reply whose encoding differs from `dnswire.encode`, and a REFUSED with no question), silence → SERVFAIL, unparseable first hop → SERVFAIL, module exception, `MODULE_ERROR`, empty `FINISHED`, NXDOMAIN `return_rcode` wiping records, and `reply` versus `reply_servfail` are pinned. `base_rcode` keeps NXDOMAIN in the message flags and lifts other rcodes into `return_rcode`; the REFUSED relay and the NXDOMAIN override are the two sides I can see a test for. `pfb_unbound.py` only assigns `RCODE_NOERROR` and `RCODE_NXDOMAIN` (grep); an rcode above 15 ORed into the flag word is latent and untested. Reply callbacks for FORMERR-before-the-module are not fired; I did not find a test that says so, and the consequence is a log line that would not be written. Left in this paragraph rather than a candidate because I cannot say the module expected a callback on a packet it never saw.

`_chase_cname`. One planted CNAME, one chase, a second restart becomes SERVFAIL, a restart with nothing planted does not chase, DO is copied onto the chase, the chase is a new RD query, the client's bytes are the first upstream query, a blocked target becomes the block answer, and silence or a parseable negative becomes the baked address. Those I read in `test_safesearch.py` and they match the code. Unparseable chase bytes are candidate 3. The chase id is `secrets.randbits(16)`; tests parse the chase and do not require a fixed id.

`_error` / `_answer` / `_edns_for`. QR, RD both ways, RA when RD is set, question echo, case preserved via owner compression, and "an OPT is present" are pinned. CD, AA, RA when RD is clear, and the OPT's UDP size are candidates 1 and 7.

UDP and TCP listeners, caps, idle, handshake. In-flight UDP drop and the one-line-per-burst log, TCP/DoT close-at-accept, the slot freed when the peer is already gone, idle timeout actually closing a silent client (the constant is patched; `TCP_IDLE_TIMEOUT == 30` is a separate assert), handshake deadline constant and a client that never sends a ClientHello, a non-TLS byte on the DoT port not killing the listener, and "TCP cap does not drop UDP" are pinned by tests I read. Drain-on-a-stuck-reader is candidate 5. IPv6 bind is candidate 2.

`_forward_udp` and `_TcpUpstream`. Wrong id and short datagrams are ignored until the matching reply or the timeout (`test_hostile.py`). An idle close of the upstream TCP connection is retried once. The first-use failure returns `None` without a retry; the idle test would still pass if every failure were retried, so "do not retry a brand-new connection" is not pinned. Consequence if it changed: a down Unbound would add a second timeout before SERVFAIL. Not given its own row because the user-visible result is still SERVFAIL.

`serve`, `boot`, `shutdown`, `drop_privileges`, `bind_all`, observer socket. Order "TLS context, bind, drop, then boot", unknown user before bind, a refused `set*id` before boot, skip-one-address, DoT bind failure leaving plain DNS up, nothing-bound exits 1 without booting, observer socket mode `0600` after `serve_observer` returns, stale socket replaced, non-socket left in place, and "DNS still served when the socket cannot be created" are pinned. Success-path stderr restore is pinned. Failure-path restore is candidate 8. The `0600` check is after `chmod`; the window before it is outside this area (below). `uninstall` does not restore the cwd; the docstring says so, and tests chdir themselves. I did not find a test that the cwd stays.

CLI. Defaults for listen/port/upstream/module-dir, `--dot` off, config path, `--user` default `None`, `--no-module` off unless asked, and `parse_hostport` for v4, `[::1]`, and garbage are pinned. `--timeout` and `--port` have no range check. A negative `--timeout` reaches `asyncio.wait_for`; I did not confirm the exception (the socket probe was blocked before that line ran). Settle: `python -c` with `wait_for(..., timeout=-1)`. If it raises `ValueError`, that exception is outside `_forward_udp`'s `except` and a query task dies instead of SERVFAIL. Latent unless an operator passes it; the generated rc line was not read (PHP).

`dnswire`. Round-trip, compression of owner names, expansion of names inside the RFC 1035 rdata types, OPT DO, text RRs the module writes (A, AAAA, CNAME, TXT, SOA), truncation, pointer loops, reserved label types, 63/255 limits, and trailing junk are pinned by `test_dnswire.py` assertions I read against the parser. Hop cap boundary is candidate 11. `encode` lowercases only the compression key and writes the original label bytes; the block-answer case test is the pin. `rr_from_text` rejects MX and a bad A; types the module does not write are out of the codec on purpose.

`proxyv2`. v4/v6, UDP/TCP, length, mixed family, and a non-address are pinned in `test_proxyv2.py` by construction of the header, and the live UDP/TCP test compares the bytes the stand-in recorded with `proxyv2.header(...)`. The stand-in and the code share that function, so a bug in the header layout that both sides share would pass the live test and fail `test_proxyv2.py` only if those expected bytes were computed independently. I read `test_proxyv2.py` as hand-built expectations (signature, family nibble, ports). Sound on that reading.

`pfsense_dot`. Missing file, bad XML, empty cert ref, CA loop ending, tlsport fallback to 853, `enablessl` ignored, passphrase callback refusing instead of prompting, private temp files gone after success and after a failed load, TLS 1.2 minimum, and a real DoT client getting the TLS peer's address in the header are what the tests I read assert. `test_the_temporary_key_files_are_gone_after_a_failed_load` spies `load_cert_chain` and still calls the real loader; the encrypted case uses the production password callback. I did not re-read the serve-DoT test body past its name and the setup; the helper `dot_exchange` is a real TLS handshake. Marked examined via the helper and the test list, not line-by-line for `test_tls_1_2_and_1_3_clients_are_both_served`.

Observer script and `_upstream_report`. The script sends one JSON datagram and swallows `OSError`; a describing failure warns once. The proxy drops a bad report, warns once, and still logs the next good one. Bool qtype, non-hex, over-cap options, at-cap options, empty client, and "not forwarding means do not log" are pinned. Empty qname and the exact 1024 boundary are in the closing row. The end-to-end "what the observer sends, the proxy logs" test uses the shim's qstate, not Unbound's pythonmod. The Docker tests are the real-Unbound side; I read their fixtures and the signature table, not every assertion body.

`unbound_shim`. Expected names come from `pfb_unbound.py`'s `TYPE_CHECKING` import, and integer constants are compared to `stubs/python/unboundmodule.py`. That fails if a name or an int drifts. Callbacks, a raising callback logged and not propagated, RRSet past-the-end as `None`, RRSIG attachment, and install/uninstall of builtins are tested in `test_unbound_shim.py` (I read the name/constant tests and the install functions; the DNSMessage layout tests I did not re-derive). `tests/conftest.py` copies the stub onto `builtins` and imports `pfb_unbound` at collection. `shim.install` saves that state, swaps in a second module object, and `uninstall` puts the stub back. `reset_pfb_globals` mutates the conftest import, not the booted module. I do not see those two copies sharing the `pfb` dict. `booted` restores stderr via monkeypatch and calls `shutdown` in `finally`.

Fixtures and stand-ins. `FakeUnbound.answer` parses one question and builds a reply with the codec; the relay tests that need a reply the codec would not reproduce use a raw `forward`. That split is deliberate and the raw test is real. `module_dir` symlinks the shipped module and writes a one-name feed. `hang_guard` is a 60s `SIGALRM` around function-scoped fixtures only; the Docker build is module-scoped and outside it, which matches the comment. The hung-test test spawns pytest with `addopts=` cleared and `PFB_TEST_TIMEOUT=1`. I did not run it. `certificate` is module-scoped and shells out to `openssl` (failure, not skip).

`test_unbound_clause_shape.py`. The clause text is scraped from `DnsProxyResolverMoveTest::BLOCK`, then Unbound is run in its own netns and `/proc/net` is compared to loopback 5353/5354. I read the scraper and the socket parse. The socket assert is the pin; the prefix assert is only the start and end of the string. A clause that moved the sockets differently would fail the socket test. I did not open the PHP test, so I am not claiming the constant matches production PHP.

`test_integration_unbound.py` fixtures. Host network, unique container name, fail-not-skip on a missing daemon, log follow with a 10s watchdog. Group-policy bypass and "two clients, one name" are here, not in a unit test; they are pinned only when this module runs. Candidate 10 is why that run is not stable under the default invocation. Bodies after line 220 were sampled (signature table, the concurrent test's client list, the closing RA/AA/EDE assert), not read line by line. Marked partial.

`test_listen_errors.py`, `test_no_module.py`, `test_connection_limits.py`, `test_dot.py`. Read the test list, the serve helpers' patterns, the idle and traceback sections, and the DoT file-lifecycle tests. I did not re-read every assertion. Nothing in those names contradicted the code I read except where a candidate already points (IPv6, drain, allowlist).

Views. None in this tree. Stopped.

## Outside my area

- `pfb_dns_proxy.py:447`: the observer socket is `bind`ed, then `chmod 0600`. Until the chmod, the file exists with the process umask (typically world-accessible). A local user can send one datagram in that window. The test checks the mode after `serve_observer` returns.

## Not checked

- PHP DNSBL page, widget, and the smoke UI tests the pre-walk listed. The brief keeps PHP, rc, and UI out of this review. Not opened.
- `tests/smoke/test_smoke_dns_proxy.py` and the shell chroot spec. Not opened. The Python tests do not replace them.
- Line-by-line bodies of the later `test_integration_unbound.py` cases, and of `test_tls_1_2_and_1_3_clients_are_both_served`. Fixtures and helpers for those were read.
- The suite was not run. `asyncio.wait_for` with a negative timeout was not executed.
- `pfb_unbound.py` was grepped (`return_rcode`, `query_flags`, AA), not read as a whole. `query_flags` has no readers there, so the qstate flag argument is unused by the module today.
