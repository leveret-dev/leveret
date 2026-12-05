# Security review, run B

Head `8ce115ea7e36968faba216c9769fa5c4b268c29b`. Scope: every file under `src/usr/local/pkg/pfblockerng/dns_proxy/` and `tests/dns_proxy/` in the snapshot at `scratchpad/pfb-3517`, read whole. PHP, the rc script and `pfb_unbound.py` were read only where the proxy calls them or where they decide who may talk to Unbound. Files were taken in reverse path order (tests, then product). The pre-walk at `out8-grok/B/prewalk-security.md` was a head start; the rows below come from the code.

No tests were executed. Nothing in the checkout was modified.

# Candidates

1. **Non-query opcodes skip the blocklist, the record cap and the parser, and the client is given Unbound's reply.**
   - Reach: `default`. Confidence: `sure` that the filter is skipped; `suspicion` on whether Unbound returns address data.
   - `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:337`
   - Any client who can send a datagram or a TCP frame to a listen address controls the DNS opcode (header bits 11–14). `resolve` forwards the original bytes as soon as the opcode is not QUERY, before `qdcount`, before `MAX_QUERY_RRS`, and before `dnswire.parse`. The module never runs, so a name on the blocklist is not evaluated and nothing is written to the DNSBL log.
   - Scenario: a QUERY for `blocked.example` is sinkholed. The same question with opcode NOTIFY (4), which is what `tests/dns_proxy/test_frontend_e2e.py:192` builds, is forwarded whole and the bytes Unbound returns are what the client receives. The same path accepts a TCP frame whose 16-bit length is 65535 and whose header counts would have been FORMERR on a QUERY.
   - Consequence: the client receives Unbound's answer for a name the filter was there to stop, and can hand Unbound packets the proxy refuses to parse. What would settle the address-leak half: Unbound's opcode check in the version pfSense ships. This review did not open that source. The skip itself is already what the e2e test locks in.

2. **Answers the proxy builds itself are not covered by Unbound's access control, and there is no rate limit on them.**
   - Reach: `supported`. Confidence: `sure`.
   - `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:347` and `:406`
   - A client the resolver is configured to refuse still has a source address the kernel delivers. `resolve` sinkholes, FORMERRs and SERVFAILs from the module and from its own header checks, then `_UdpServer._handle` `sendto`s that reply to the request's source. Unbound's `access-control` runs only on queries that are forwarded, and the proxy stamps the source into the PROXYv2 header (`proxyv2.py:12`). The integration test `test_client_in_a_refused_subnet_gets_refused_through_the_proxy` covers a name that is forwarded, not a name the module answers.
   - Scenario: the saved resolver listens on an interface a guest or WAN host can reach, and Unbound's ACL refuses that source. The host sends a UDP query for a listed name, or a one-question packet that fails parsing.
   - Consequence: that host learns which names are listed (sinkhole versus REFUSED) and can reflect the sinkhole or FORMERR at a spoofed source. Nothing in the proxy applies Unbound's response-rate limit to these replies, so one sender can repeat them as fast as the socket accepts.

3. **With the proxy on, Unbound still answers plain DNS on loopback 5354, and the blocklist module is not loaded there.**
   - Reach: `supported`. Confidence: `sure`.
   - `src/usr/local/pkg/pfblockerng/pfblockerng.inc:3550` and `:12488`
   - The move writes `port: 5354`, `interface: 127.0.0.1@5353`, `interface: ::1@5353`, `proxy-protocol-port: 5353`, plus `access-control` lines for saved IPv6 LANs. pfSense's own preamble, which the clause does not remove, allows `127.0.0.0/8` and `::1`. `tests/dns_proxy/test_unbound_clause_shape.py:128` requires Unbound to hold TCP and UDP on 127.0.0.1 and ::1 for both 5353 and 5354. While the snapshot is set, `pfb_unbound_python` points Unbound at `pfb_upstream_observer.py`, which only relays and never filters (`pfb_upstream_observer.py:70`).
   - Scenario: any process on the firewall sends a normal QUERY to `127.0.0.1:5354` or `::1:5354`.
   - Consequence: that process resolves names the proxy would sinkhole, and the query is absent from the DNSBL log. Loopback is enough; the PROXY port is not required for this one.

4. **The PROXYv2 port trusts whoever can connect to it.**
   - Reach: `supported`. Confidence: `sure` about the missing check; `likely` about Unbound applying the header to ACL and logs (Unbound's documented PROXY behaviour, not re-read from Unbound's source here).
   - `src/usr/local/pkg/pfblockerng/pfblockerng.inc:12490` and `src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12`
   - `proxy-protocol-port: 5353` is bound on loopback and the header carries no secret. `header()` copies the addresses it is given. A local process opens UDP or TCP to `127.0.0.1:5353`, writes a v2 header whose source is some allowed LAN address, then a QUERY.
   - Consequence: Unbound treats the forged address as the client for access control and its query log. The observer then reports that address, and the proxy logs an upstream block against the victim (`pfb_unbound.py:3918`). Combined with candidate 3, a local process already has unfiltered resolution; this adds forged identity. A LAN client does not reach 5353 unless something publishes it.

5. **The UDP, TCP and DoT budgets are process-wide, and one TCP connection can spin the only thread.**
   - Reach: `default`. Confidence: `sure`.
   - `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:89`, `:523`, `:537`, `:565`
   - Any client who can open the listen port shares `MAX_UDP_INFLIGHT` (512) and `MAX_TCP_CLIENTS` (128) with everyone else. Each UDP slot holds an upstream socket until the 5 s timeout. Each TCP or DoT slot is held by an idle connection for 30 s, or by a DoT handshake for 10 s, and a handshake counts before any TLS bytes (`:534`). There is no per-address cap.
   - On TCP and DoT, after the 2-byte length, `readexactly(size)` accepts any `size` from 0 through 65535 (`:539` and the upstream twin at `:653`). `size == 0` makes `readexactly(0)` return at once, `resolve` drops the empty body, and the loop does not write and does not wait. One connection can repeat that without the idle timer ever firing, on the single asyncio thread that also serves every other client. A `size` of 65535 forces a full-size buffer on each of up to 128 connections (about 8 MiB) plus one upstream connection each.
   - Scenario: one LAN host opens 128 TCP connections and dribbles a byte every 29 s, or sends a stream of 2-byte zero lengths on one connection, or keeps 512 UDP queries outstanding against names the module forwards.
   - Consequence: other clients' UDP queries are dropped and their TCP/DoT connections are closed at accept, and a zero-length stream keeps the resolver's only thread busy. The caps do bound the file descriptors and the 64 KiB buffers; they do not bound one party separately from the others, and they do not bound this spin.

6. **A blocklist regular expression runs to completion on that same thread.**
   - Reach: `supported` (regex blocking on, which the module loads from feeds and from `MAIN.regex_list`). Confidence: `sure` that the match cannot be cut short; `suspicion` on how slow a pattern is that has already passed the shape gate.
   - `src/usr/local/pkg/pfblockerng/pfb_unbound.py:5329`, called from `operate` under `pfb_dns_proxy.py:358`
   - The client controls the query name. `_regex_timed_search` says a match cannot be interrupted and only records the time so the pattern can be evicted after it returns. The proxy calls `module.operate` on the event-loop thread and has no deadline of its own.
   - Scenario: a listed pattern whose shape gate let it through is searched against a name chosen to make that pattern slow.
   - Consequence: until that first search returns, UDP, TCP, DoT and observer datagrams are not handled. What would settle it: a pattern that `_regex_is_catastrophic_shape` accepts and a name that makes `pattern.search` run for seconds. This review did not search the feed files for one.

7. **The default is to stay root, then import Python from a directory the unbound user can create files in.**
   - Reach: `supported`. Confidence: `sure` about the import order; `likely` that `/var/unbound` is writable by user unbound (that is why the socket bind after the drop can succeed).
   - `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:686` and `:734`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:448`
   - `--user` defaults to unset, and unset skips `drop_privileges`. The module docstring's example command line does not pass `--user`. `install` does `sys.path.insert(0, module_dir)` and `chdir` before `exec_module` of `pfb_unbound.py`. The packaged rc script does pass `--user unbound` (`pfblockerng.inc:4061`), and the drop is before `boot`, so the service as generated does not take this path. `tests/dns_proxy/test_privilege_drop.py:39` locks the default in.
   - Scenario: the process is started as root the way the docstring shows, with `--module-dir /var/unbound`. User unbound has already created `/var/unbound/json.py` (or another top-level name `pfb_unbound.py` imports).
   - Consequence: that file runs as root. With `--user unbound` the same file runs as unbound, which is the user who wrote it.

8. **Whoever can send to `pfb_upstream.sock` chooses the client address and the name in an upstream-block alert.**
   - Reach: `supported` (the socket owner, user unbound after the drop). Confidence: `sure`.
   - `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:267` and `:433`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3918`
   - The datagram is JSON. Caps limit qname length, option count and option hex. `client` is either empty or an IP. There is no check that this process forwarded that query, and `datagram_received` runs the module callback on the event-loop thread. `inplace_cb_query_response` logs and increments the Upstream counter. An empty `client` is stored as `""`, and `_client_ip_from_qstate` treats a blank address as `127.0.0.1`. `tests/dns_proxy/test_upstream_observer.py:222` locks that attribution in.
   - The socket is mode `0600` only after `bind` then `chmod` (`:447`). Final mode hides it from other users when the umask is `022` (bind would create mode `0644`, which is not writable by group or other). A umask of `0` leaves it writable by everyone until `chmod`.
   - A path that exists and is not a socket is left in place and the listener is not created (`:442`, locked in by `test_a_file_that_is_not_a_socket_is_never_removed`). User unbound can create that file because the working directory has to be writable by the dropped user.
   - Scenario: a process running as unbound `sendto`s a report whose `client` is a LAN address and whose `qname` is some listed-looking name, with flags that `classify_upstream_block` treats as an upstream block. Or it plants a regular file at `pfb_upstream.sock` before the proxy binds.
   - Consequence: `dnsbl.log` and the Upstream counter blame that LAN address, or upstream-block detection stays off while resolution continues. This review did not find a forwarding gate inside `inplace_cb_query_response`; the gain is forged alerts and a silenced detector, not a changed DNS answer. What would settle the chmod window: the umask of the rc-started process.

9. **A TCP reply is the next frame on the connection, with no check that it is the reply to this query.**
   - Reach: `latent`. Confidence: `suspicion`.
   - `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:651`
   - UDP keeps the datagram only when the first two bytes match the query id (`:605`) and the socket is connected to the upstream address. `_TcpUpstream.__call__` writes the length-prefixed query and returns whatever frame arrives next. If the module leaves the message unchanged, those bytes are what the client gets (`:373`).
   - Scenario: the upstream TCP stream delivers a frame whose id or question is not the one just written, and the connection is still open. This review did not find a path that keeps the connection after a short read; a timeout closes it.
   - Consequence: the client would be given another message's body. What would settle it: a sequence in which Unbound, or a writer on `127.0.0.1:5353`, produces a second frame on a connection the proxy still reads.

10. **The SafeSearch chase appends every answer-section RR from Unbound and does not look the target up through the filter first.**
    - Reach: `supported` (SafeSearch CNAME redirect configured). Confidence: `suspicion`.
    - `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:384`
    - The planted CNAME target comes from the module's SafeSearch table, not from the raw query. `_chase_cname` calls `forward` on that target, so the blocklist's NEW pass does not see it, then builds a message from the planted CNAME plus `parse(wire).answers` with no check that each RR's owner is the target. The module's later pass can still replace the whole answer; `test_a_target_the_dnsbl_blocks_gets_the_block_answer` says a listed target becomes a block answer.
    - Scenario: Unbound's chase reply carries an address RR whose owner is not the SafeSearch target, and the module's post-restart pass still finishes.
    - Consequence: the client is given those extra records under the SafeSearch name's response. The lookup of a listed target also leaves the box toward upstream before the block answer is substituted. What would settle it: one Unbound reply whose answer section has an RR outside the target name, and the bytes the proxy then sends.

11. **Failed-query names are written to a log the proxy never restricts.**
    - Reach: `supported` (any local user who can read the log directory). Confidence: `likely` on the mode; `sure` that the name is logged and that this code never chmods the file.
    - `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:350` and `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4061`
    - On silence from Unbound the proxy logs `no reply from Unbound for {question.name} {type}` through `shim.log_*`, which writes `sys.__stderr__`. The rc script starts the process under `daemon -o` on `/var/log/pfblockerng/dns_proxy.log`. Nothing in the Python sets that file's mode. `pfb_global` creates the directory mode `0755`.
    - Scenario: a client queries a name, Unbound does not answer, a local account reads the log.
    - Consequence: that account sees queried names (and, in tracebacks from `resolve`'s `except`, whatever the module put on the traceback). What would settle the mode: the umask `daemon(8)` inherits from the rc script on pfSense. `_log_text` in the module does escape the DNSBL log line; this stderr line does not go through it. `labels_to_text` already escapes non-printable label bytes, so a newline in a label does not become a raw newline here.

12. **Legacy DNS-TXT control treats "peer is loopback" as authority, and the proxy always listens on loopback.**
    - Reach: `supported`, and only when `python_control_legacy` is on. The module comment says the default is off. Confidence: `sure` about the check.
    - `src/usr/local/pkg/pfblockerng/pfb_unbound.py:7478`
    - The client address the proxy stores is the kernel peer, after IPv4-mapped normalisation (`pfb_dns_proxy.py:163`). For a TXT name starting with `python_control.`, the module runs the command when that address is `127.0.0.1`, `::1` or `::ffff:127.0.0.1`. The rc script always adds those loopback listen addresses.
    - Scenario: an operator turns the legacy switch on. Any local process sends the TXT command to `127.0.0.1` on the proxy port.
    - Consequence: that process runs the DNSBL control command. A remote host is not the peer of the loopback socket, so this is local.

# Inventory

Verdicts are against the seven obligations: (1) data stays data to the interpreter, (2) restricted actions are authorised at the point they run, (3) private material stays restricted from creation, (4) a path or a socket is not trusted just because it is where the program looks, (5) one party's cost is bounded for that party, (6) parsers survive broken input, (7) a check that cannot finish denies the action.

## Tests, reverse path order

`tests/dns_proxy/test_upstream_observer.py`. Entry: crafted observer datagrams and a non-socket path. (1) holds for the cases `MALFORMED` lists (bad JSON, over-long qname, too many options, bad hex): the proxy drops them. (4) the private-socket test checks the mode after `chmod`, not the window before it. (7) a non-socket is preserved and detection stays off; the test calls that success. See candidates 8.

`tests/dns_proxy/test_unbound_shim.py`. Not line-read. Unexamined.

`tests/dns_proxy/test_unbound_clause_shape.py`. The preamble and `_our_clause` / socket assertion were read. They require plain 5354 and PROXY 5353 on loopback, and the preamble allows `127.0.0.0/8`. See candidates 3 and 4. The Docker runner was not executed.

`tests/dns_proxy/test_safesearch.py`. Not line-read. The chase behaviour was taken from product code and from the test name `test_a_target_the_dnsbl_blocks_gets_the_block_answer` in the earlier symbol list. Unexamined beyond that name.

`tests/dns_proxy/test_proxyv2.py`. Symbol list only (family mismatch rejected, length field, v4/v6 TCP/UDP). Unexamined line by line. `proxyv2.header` itself was read.

`tests/dns_proxy/test_privilege_drop.py`. Read the default-user test and the order test. (2) when `--user` is set, TLS and bind happen, then `setgroups([])`, `setgid`, `setuid`, then boot. Holds for that path. The default `--user` is `None`. See candidate 7. The real-process tests later in the file were not line-read.

`tests/dns_proxy/test_no_module.py`. Symbol list only. Unexamined. Product `--no-module` forwards every parsed query and was read.

`tests/dns_proxy/test_listen_errors.py`. Symbol list only. Unexamined. Product `bind_all` skips one bad address and exits 1 only when none bind; that fail-closed path was read (`:730`).

`tests/dns_proxy/test_integration_unbound.py`. Read the Unbound config template (`access-control: 0.0.0.0/0 refuse`, loopback allow, one refused client) and the test name for the refused client. The rest was not line-read. See candidate 2.

`tests/dns_proxy/test_hostile.py`. Symbol list and the opcode interaction via the e2e file. The hostile tests cover pointer chains, the 8-RR cap, the UDP inflight cap, and a client that stops reading. They do not cover a zero-length TCP frame or a non-zero opcode with a huge count. Unexamined line by line.

`tests/dns_proxy/test_frontend_e2e.py`. Read `test_non_query_opcode_bypasses_the_module_and_goes_to_unbound` (`:192`) and the surrounding drop/FORMERR tests. See candidate 1. The rest of the file was not line-read.

`tests/dns_proxy/test_dot.py`. Symbol list only. Unexamined. Product DoT loading was read.

`tests/dns_proxy/test_dnswire.py`. Symbol list only. Unexamined. Product `dnswire.py` was read.

`tests/dns_proxy/test_connection_limits.py`. Symbol list only. The names cover the global cap, the 30 s idle timeout and the 10 s handshake, not a per-address cap and not a zero-length frame. See candidate 5. Unexamined line by line.

`tests/dns_proxy/hang_guard.py`. Read. A 60 s `SIGALRM` around each test. No production entry. Obligations do not apply. Holds as test-only.

`tests/dns_proxy/frontend_helpers.py`, `frontend_constants.py`, `dot_helpers.py`. Not line-read. Unexamined. They are the harness the pre-walk named.

`tests/dns_proxy/conftest.py`. Read. Puts the proxy on `sys.path` and boots the shipped module from a temp dir of symlinks. Test-only. (4) the fixture trusts the symlinks it just created. Holds for the test process.

## Product code, reverse path order

`unbound_shim.py` `install` / `uninstall` (`:437`). Entry: `module_dir` from the operator. (1) `exec_module` runs whatever `pfb_unbound.py` and the modules it imports from that directory are; that is code, not data. (2) authorised only by whoever can start the process and whoever can write the directory. See candidate 7. (4) the directory is whatever `--module-dir` says, default `/var/unbound`, with no hash of the file. Holds only if that directory is as trusted as the proxy user. After a successful `--user` drop, the import runs as that user.

`unbound_shim.py` `qname_list` (`:179`), `set_return_msg` / `rr_from_text` (`:273`). Entry: names the proxy parsed, and RR text the module built. (1) `rr_from_text` goes through `dnswire` encoders (`shlex.split` for TXT, `ipaddress` for A/AAAA); a bad line returns False and the query becomes SERVFAIL. Holds for module-built text. (6) `qname_list` raises `UnicodeDecodeError` on a non-UTF-8 label; `get_tld` in the module catches that and uses an empty TLD. An exception that escapes `operate` is caught in `resolve` and becomes SERVFAIL (`:377`). Holds as fail-closed for that query.

`unbound_shim.py` `fire_reply_callback` / `fire_query_response` (`:346`, `:358`). (7) an exception in the callback is logged and the reply still goes out. Holds for availability of the answer. It also means a callback cannot deny the answer by failing. The query-response callback is log-only (candidate 8).

`proxyv2.py` `header` (`:12`). Entry: kernel peer and local address after `proxy_endpoints`. (1) `ipaddress.ip_address` plus `packed` and a 16-bit port; a non-IP raises, mixed families raise. Holds. The header is not authenticated (candidate 4). `proxy_endpoints` (`pfb_dns_proxy.py:170`) rewrites an IPv4-mapped peer to IPv4 and a different-family local address to `0.0.0.0` or `::`. (1) holds as a pure function of those tuples. A mapped peer and a v4 peer become the same PROXYv2 client; that is the same host.

`pfsense_dot.py` `read_settings` (`:62`) and `server_context` (`:97`). Entry: `config.xml` from `--pfsense-config`, default `/cf/conf/config.xml`. (1) certificate and key are base64 with `validate=True`; the port is a decimal in range or 853. They are loaded as PEM, not interpolated into a shell. Holds. (3) the PEM is written with `os.open(..., 0600)` and `O_EXCL` inside a `TemporaryDirectory`, and the directory is removed when `load_cert_chain` returns, including on failure. Holds. `os.open`'s mode is masked by umask, and `0600` has no group or other bits for a umask to expose. (4) the file is trusted because of its path. Assumed: on pfSense only root writes `/cf/conf/config.xml`. (6) a parse error, a missing cert, a bad base64 blob, or a passphrase (`_refuse_passphrase`) becomes `DotConfigError`. (7) `_dot_setup` logs one line and leaves DoT off; plain DNS and the module still serve. That denies DoT and keeps the filter. Holds. ElementTree entity behaviour was not executed; external entities are not requested by this code. Assumed from CPython's default expat setup.

`pfb_upstream_observer.py` `relay_upstream_response` (`:80`). Entry: Unbound's qstate and the raw upstream message, inside Unbound. (1) the report is JSON of client, qname, qtype, flags and hex options. No shell. Holds as data. (5) the list comprehension hex-encodes every EDNS option Unbound attached, with no cap on the sender side. Bounded by the DNS message Unbound already held. A send failure is ignored so the answer is not delayed (`:93`). Holds for the client's latency. The receiver's caps are on the proxy (candidate 8).

`pfb_dns_proxy.py` CLI `parse_args` (`:670`). Entry: argv, root-owned in the rc script. Listen addresses are shell-quoted in `pfb_dns_proxy_service`. The port in the rc script is checked to be 1–65535; the Python `--port` is an unbounded `int`. An operator-only input. (2) `--user` default is the root-keeping path (candidate 7). `--no-module` forwards every query that passes the header checks. That is an explicit mode the rc script uses when the module is not wanted.

`pfb_dns_proxy.py` `drop_privileges` (`:149`). (2) `setgroups([])`, then `setgid`, then `setuid`, and an `OSError` becomes `DropError` and exit 1 before `boot`. Holds for "no extra groups". Permanence of the drop (saved uid cleared) is assumed from FreeBSD `setuid(2)` when the caller is root; the man page was not opened in this review. Unknown user fails before `bind` (`:723`). Holds.

`pfb_dns_proxy.py` `bind` / `serve` (`:204`, `:707`). (2) port 53 and the DoT port are bound as the starting user, then the drop, then the module. Holds when `--user` is set. (7) no address bound means exit 1 and the listeners that did open are closed. One bad address is skipped. Holds.

`pfb_dns_proxy.py` `resolve` header gate (`:334`). Entry: UDP payload and TCP frame body from any peer who can reach a listen socket. (1) QR set or shorter than 12 bytes: drop, no answer. Holds against reflection of responses. (1) and (6) opcode not QUERY: raw forward. Fails; candidate 1. (6) QUERY with `qdcount != 1` or more than 8 other RRs: header-only FORMERR, parser not called. Holds. (6) `WireError`: FORMERR. Holds. (5) those FORMERR and sinkhole replies are not per-client limited. Fails; candidate 2 and 5.

`pfb_dns_proxy.py` module decision and relay (`:353`). (2) the blocklist runs only for opcode 0. Fails; candidate 1. (1) when the module leaves Unbound's message unchanged, the original reply bytes are returned, so a name inside them is whatever Unbound sent. Holds if Unbound is the only writer on the upstream port (candidate 4 says a local process can also be that writer). (7) an exception becomes SERVFAIL. Holds for that query.

`pfb_dns_proxy.py` `_chase_cname` (`:384`). See candidate 10. (5) at most one chase; a second `MODULE_RESTART_NEXT` becomes SERVFAIL (`:403`). Holds for chase count. The chase id is `secrets.randbits(16)`. Holds against a blind guess of the chase id on the connected upstream socket.

`pfb_dns_proxy.py` `_upstream_report` / `serve_observer` (`:267`, `:433`). See candidate 8. (1) JSON is parsed and then field-checked; `bytes.fromhex` only after the length cap; `RecursionError` is a `ValueError` and the datagram is dropped. Holds for injection into the JSON decoder. (6) over-cap reports are dropped. Holds. (4) the peer is trusted because it could send to a `0600` socket. Fails the "not merely because it is there" bar for alert attribution. (7) a malformed datagram does not change DNS answers. Holds. A path that is not a socket disables detection and resolution continues. Fails closed for the socket, fails open for the detector.

`pfb_dns_proxy.py` `_tcp_client` (`:515`). Entry: TCP peer, then optionally a TLS client. (2) the peer address is the kernel's, passed through `proxy_endpoints`. Holds for "who is the client". (5) the cap is global and a zero-length frame spins. Fails; candidate 5. (6) length `0` is accepted; length above 65535 cannot be expressed in 16 bits. The assumption "a DNS message is at most 64 KiB" holds by the framing. The assumption "a tiny frame costs a tiny amount of work and then the connection waits" fails for `size == 0`. (7) a short read, timeout or `OSError` closes the connection. Holds. `struct.pack("!H", len(reply))` raises `struct.error` (not an `OSError`) if a self-built reply exceeds 65535 bytes; that exception leaves this handler. Suspicion, latent: one connection dies. This review did not build a reply that large.

`pfb_dns_proxy.py` `_UdpServer.datagram_received` (`:565`). (5) global inflight cap. Fails as a per-party limit; the cap itself holds as a process limit. (7) over the cap the datagram is dropped. Holds (deny). A flood still wakes `datagram_received` for every datagram the kernel delivers; the drop is cheap. Assumed: the kernel, not this function, bounds how fast those calls arrive.

`pfb_dns_proxy.py` `_forward_udp` (`:613`). (1) the payload is the client's wire plus a header, on a connected UDP socket; the reply is kept only when the id matches. Holds against a reply from another source. The reply's question name is not checked before a raw relay. Latent; same shape as candidate 9, narrower because the id and the connected peer are checked. (7) timeout or `OSError` returns None and the client gets SERVFAIL. Holds.

`pfb_dns_proxy.py` `_TcpUpstream` (`:632`). See candidate 9. (7) a failed read closes the connection; an idle close is retried once. Holds for not hanging. (5) one upstream connection per client connection, so the 128 cap bounds it. Holds as a process limit, same shared budget as candidate 5.

`dnswire.py` `_read_labels` / `parse` (`:198`, `:264`). Entry: client queries that survived the opcode gate, and Unbound replies. (6) assumptions and what breaks them:
- Shorter than 12 bytes: `WireError`. Frontend already dropped `< 12`.
- Counts whose minimum encoding exceeds the packet: `WireError` before the loops (`:269`). Python integers, so the multiply does not wrap.
- Pointer not strictly backward, truncated pointer, reserved label type, label or name over the limit, more than 127 hops: `WireError`. A loop of pointers cannot form if every pointer moves backward.
- Name rdata that does not match `_NAME_LAYOUTS`: `WireError`. Types outside that map are copied as raw bytes. Holds (they are not re-parsed as names).
- Trailing bytes: ignored (`:265`). The frontend forwards the original wire when the module defers, so the tail still reaches Unbound. Unbound parses it again. Holds for the proxy's own decoder.
- Duplicate RRs and an empty question: accepted by the decoder. The frontend rejects `qdcount != 1` before `parse` for QUERY.
(1) owner names are compressed only as DNS pointers with a 14-bit offset guard (`encode`, `len(out) < 0x4000`). Holds. (5) a name is at most 255 octets and 127 hops, and a QUERY is at most 1 question plus 8 RRs before `parse`. Holds for client queries. An upstream reply is bounded by the 16-bit TCP length or one UDP datagram, and `parse` walks each RR once. Holds.

`dnswire.py` `rr_from_text` (`:366`). Entry: text the module placed in `DNSMessage`. (1) `shlex.split` is a splitter, not a shell. Holds. A quote in that text can make encoding fail, which `set_return_msg` turns into False and the proxy turns into SERVFAIL. Holds.

`pfb_unbound.py` paths the proxy drives (not a file of this diff, read as the other side):
- `operate` (`:7387`) evaluates `get_q_name_qstate(...).lower()` against the in-memory lists. (1) the lookup key is the presentation string the shim built. Holds for ordinary ASCII names, which `labels_to_text` leaves readable and `.lower()` folds. A label byte above `0x7E` becomes `\DDD` in that string. Assumed: the blocklist keys are the same presentation form Unbound's own `qname_str` used to produce. This review did not compare the shim's escapes to pythonmod's `qname_str`. What would settle a bypass: a listed name whose wire labels are non-ASCII, a shim `qname_str` that does not hit `dataDB`, and Unbound still resolving the original wire because the module returned `MODULE_WAIT_MODULE`.
- `_gp_bypassed` (`:1479`) uses the peer address the proxy stored. (2) holds for "the client is that peer". It does not consult Unbound's ACL (candidate 2).
- `inplace_cb_query_response` (`:3918`). See candidate 8.
- `_regex_timed_search` (`:5329`). See candidate 6.
- `_dnsbl_path_within_base` (`:5775`) realpath-checks manifest feed paths. (4) holds against `..` and a symlink that points outside the manifest directory at check time. A swap of the file between `realpath` and `open` was not probed. The feed open does not use `O_NOFOLLOW`; the TOP1M open does.
- Control file `pfb_py_control` (`:1751`). (2) the comment says mode `0640`, root writes, unbound reads. The watcher now runs in the proxy, with cwd `/var/unbound`, so the relative path is the same host path. Assumed: PHP still publishes it mode `0640`. Not re-checked in the PHP writer.

# Outside my lens

- `storeQueryInCache` in the shim returns True and stores nothing (`unbound_shim.py:110`). SafeSearch comments treat a failed store as a reason to avoid a chase; a store that always succeeds changes that. Correctness of the chase, left once it was visible.
- `setgroups([])` drops supplementary groups instead of installing the target user's groups. The order test locks that in. It grants less, and it may surprise a user who needed a group.
- `parse` ignores bytes after the last declared record (`dnswire.py:265`).

# Not checked

- No pytest run, no crafted packet sent at a live process.
- `pfb_unbound.py` beyond the functions cited above (it is about 7700 lines).
- Unbound's source for opcode handling, PROXY ACL, and bailiwick of answer RRs. Candidates 1, 4 and 10 name that gap.
- Line-by-line reading of the test files marked unexamined above, and of `frontend_helpers.py`, `frontend_constants.py`, `dot_helpers.py`.
- `__pycache__` under `dns_proxy/`.
- The umask of the rc script, the mode `daemon -o` creates, and the owner of `/var/unbound` on a real pfSense install.
- FreeBSD `setuid(2)` from the manual page, for whether the saved uid is cleared.
- PHP that builds the listen list, beyond `pfb_dns_proxy_listen`, `pfb_dns_proxy_service` and `pfb_dns_proxy_resolver_locked`.
