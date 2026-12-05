# Security review, run A

Checkout `pfb-3517`, head `8ce115ea7e36968faba216c9769fa5c4b268c29b`. Scope was the new Python under `src/usr/local/pkg/pfblockerng/dns_proxy/` and `tests/dns_proxy/`. PHP and rc were read only where they are the other side of a proxy behavior (how the package starts the process, where Unbound listens, and that Unbound does not load `pfb_unbound.py` while the proxy is up). No files were changed. Tests were not run. Pre-walk: `out8-grok/A/prewalk-security.md` (used as a head start, then searched again).

CPython 3.13.5 on this host: `StreamReader.readexactly(0)` returns `b''` without waiting, and a task that only awaits that kind of coroutine does not let other tasks run. `xml.etree.ElementTree` rejects external entities and refuses DTD amplification past its built-in limit. The checked-in `__pycache__/*.cpython-313.pyc` files have the same mtime and source-size fields as the `.py` files beside them.

## Candidates

### 1. A TCP or DoT client can pin the process with zero-length frames

- Reach: default
- Confidence: sure
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:537-546`
- What is wrong: the client connection loop treats a 16-bit length of 0 as a query. `readexactly(0)` returns immediately and does not wait for the socket, and `resolve` of a short buffer returns `None` without waiting either. The loop then reads the next frame.
- Scenario: a client that can open TCP (or finish a DoT handshake) to a listen address writes a stream of `\x00\x00` frames, or one write that fills the buffer with them. The package binds the firewall's interface addresses plus loopback (`pfblockerng.inc` around the `pfb_dns_proxy_service` start line). The CLI default `127.0.0.1` is enough for a local process.
- Consequence: this handler never returns to the event loop, so every other client stalls: UDP queries, other TCP and DoT connections, and the observer socket. One connection is enough. Closing it is the only way out; the idle timeout does not apply because the read never waits.
- Reasoning: confirmed in CPython 3.13 `asyncio.streams.StreamReader.readexactly` (`if n == 0: return b''`) and by a 100000-iteration await loop that recorded zero ticks of a concurrent sleeper. `struct.error` is not involved on this path. The hostile tests cover a client that stops reading, not a client that sends length 0.

### 2. One client can spend the whole shared UDP and TCP budget

- Reach: default
- Confidence: sure
- Where: `pfb_dns_proxy.py:89-91` (`MAX_UDP_INFLIGHT` 512, `MAX_TCP_CLIENTS` 128), `:523-525`, `:565-572`
- What is wrong: both caps are process-wide. Nothing counts per source address, and nothing limits how fast one source may open connections or send queries. TCP and DoT share the one connection cap. A UDP slot is taken before the packet is parsed and is held until Unbound answers or `--timeout` (default 5 s), and each slot opens its own upstream socket (`_forward_udp`).
- Scenario: one host that can reach the listener opens 128 TCP or DoT connections and leaves them idle (the idle timer is 30 s, the DoT handshake timer is 10 s), or sends 512 UDP queries (including spoofed sources; the slot is charged to the process, not to the real sender). It can also rotate through the cap as fast as Unbound answers, because the cap bounds concurrency, not rate.
- Consequence: every other client is dropped (UDP) or closed at accept (TCP and DoT, including clients who only wanted plain DNS while someone fills the cap with handshakes). The proxy also holds up to 512 upstream sockets and drives Unbound at that client's rate.
- Reasoning: the check and the add of a TCP writer happen with no await between them, so the count itself does not overshoot. The missing piece is whose budget it is. `_turn_away` does not read the socket, which limits work per rejected connection, and does not stop one accepted source from holding every slot.

### 3. A non-zero opcode skips filtering and the proxy returns Unbound's bytes

- Reach: default
- Confidence: sure that the filter is skipped; likely that pfSense's Unbound does not resolve that opcode (not checked in Unbound's source)
- Where: `pfb_dns_proxy.py:334-338`. Test that pins it: `tests/dns_proxy/test_frontend_e2e.py:192-202` (`test_non_query_opcode_bypasses_the_module_and_goes_to_unbound`), which sends opcode 4 for `blocked.example` and expects the canned upstream bytes back and an empty module log.
- What is wrong: after the QR-bit drop, any opcode other than QUERY is forwarded as the original datagram, before the question count, the 8-RR cap, `dnswire.parse`, and `pfb_unbound.operate`. The client is given Unbound's reply unchanged. Silence becomes a drop (`None`), not a SERVFAIL.
- Scenario: a client sends NOTIFY, UPDATE, STATUS, or any other non-zero opcode whose question name is on a block list, a SafeSearch name, or a no-AAAA name. A spoofed UDP source receives Unbound's reply.
- Consequence: DNSBL, SafeSearch, no-AAAA, IDN checks, and the block log do not run for that name. The client gets whatever Unbound answers. If Unbound answers FORMERR or NOTIMP, the client does not learn the address, but the name was still not sinkholed or counted. A NOTIFY or UPDATE that Unbound honors because it sees the proxy's PROXYv2 client, or because some check uses the loopback connection itself, is a side effect this path does not gate. The RR cap and the compression-pointer limits in `dnswire.py` do not apply to these packets; the proxy copies them through, bounded by the datagram size and the shared inflight cap.
- What would settle the data leak: the opcode branch in the Unbound build pfSense ships (worker query entry), and whether NOTIFY/UPDATE from the proxy port is acted on.

### 4. With the proxy on, Unbound on loopback answers without the DNSBL module

- Reach: supported (the package's proxy mode; not the CLI's default listen, but the configuration `pfb_dns_proxy_service` writes)
- Confidence: sure
- Where: the proxy only filters inside `Frontend.resolve` (`pfb_dns_proxy.py:346-374`) and then forwards. The other side is `pfblockerng.inc`: `pfb_unbound_dnsbl` sets `$module` false whenever the resolver has been moved (`:9871-9875`), so Unbound is given `pfb_upstream_observer.py` or no script; `pfb_dns_proxy_resolver_locked` binds `port: 5354` and `interface: 127.0.0.1@5353` / `::1@5353` with `proxy-protocol-port: 5353` (`:12488-12490`). `5354` is plain DNS.
- What is wrong: filtering moved into the proxy, and the resolver it forwards to is still a full recursive server on loopback, reachable by any local process, with no DNSBL module loaded.
- Scenario: any process on the firewall sends a normal QUERY to `127.0.0.1:5354`, or a PROXYv2 header plus a QUERY to `127.0.0.1:5353` (the header's source address is whatever the sender writes, so it can also present a group-policy bypass address).
- Consequence: that process gets recursive answers with no DNSBL sinkhole, no SafeSearch rewrite, no no-AAAA, and no IDN block. LAN clients who only use port 53 still hit the proxy. A local service, a compromised plugin, or an SSRF to loopback does not.
- Reasoning: read the two PHP branches above. The observer script's `operate` only sets `MODULE_WAIT_MODULE` / `MODULE_FINISHED` (`pfb_upstream_observer.py:70-77`); it does not filter.

### 5. Turning the proxy option on without moving Unbound turns DNSBL off

- Reach: supported
- Confidence: sure
- Where: `pfblockerng.inc:12273-12281` (`pfb_dns_proxy_refuse`) and `:9871-9875`
- What is wrong: if the toggle is on and the resolver was not moved (listen port 5353 or 5354, a conflicting `interface:` or `port:` line, a snapshot that cannot be stored), the function returns false, Unbound is told not to load `pfb_unbound.py`, and the proxy is not started. The comment in `pfb_dns_proxy_refuse` states the result: DNSBL blocks nothing. The operator gets a notice.
- Scenario: an admin enables the DNS proxy option while Custom Options already set `port:`, or the listen port is 5353 or 5354.
- Consequence: every client of the resolver gets unfiltered DNS until someone fixes the resolver or turns the option off. Failure of the move does not leave the previous filter in place.
- Reasoning: this is the PHP that decides whether the module or the proxy is the filter. Both are off together on this path.

### 6. Without `--user`, the process stays root and executes `--module-dir`

- Reach: supported (argparse default is to keep root; the package start line passes `--user unbound`)
- Confidence: sure about the code; likely about who else can write `/var/unbound` (mode of that directory was not read off a live system)
- Where: `pfb_dns_proxy.py:686` (no default user), `:723-736` (drop only if `--user` is set, then `boot`). `unbound_shim.py:437-456` (`sys.path.insert(0, module_dir)`, `os.chdir`, `spec_from_file_location` + `exec_module` of `pfb_unbound.py`).
- What is wrong: the network parser and the imported module run as the starting uid unless `--user` is passed. `install` puts `--module-dir` (default `/var/unbound`) at the front of `sys.path` and executes `pfb_unbound.py` from it. Imports the module performs after that resolve there first, so a `json.py` or `os.py` beside the script runs too.
- Scenario: the process is started as root without `--user` (the CLI default, or a hand-written rc line). A principal who can write `/var/unbound` — the unbound user, on a normal pfSense chroot — replaces `pfb_unbound.py` or plants a stdlib-shadowing module. The next start runs it as root. The packaged `daemon` line does pass `--user unbound` (`pfblockerng.inc` start command), so that path drops first and this is code execution as unbound, which that user already is.
- Consequence: without the drop, a writer of the module directory becomes root. With the drop, the same writer becomes the proxy uid only if they were not already that uid.
- What would settle the directory claim: owner and mode of `/var/unbound` on pfSense, and whether any other account can create files there.

### 7. Observer socket is chmod'd by path, and a datagram is a forged upstream-block log

- Reach: hostile (needs a writer of the socket's directory who is not already the socket's uid, and a win of the race)
- Confidence: likely
- Where: `pfb_dns_proxy.py:433-448` (`lstat`, `unlink`, `bind`, then `os.chmod(path, 0o600)`). Report acceptance: `:267-291` and `unbound_shim.py:358-367`. Effect: `pfb_unbound.py:3918-3944` and `:3291-3320`.
- What is wrong: the name is bound and only then chmod'd by path. `chmod` follows a symlink. There is no `fchmod` on the socket fd, no umask tighten around `bind`, and no check of the sender (no `SCM_CREDS`). `_upstream_report` accepts any JSON object with a qname string up to 1024 chars, a u16 qtype and flags, a client string that is either empty or some IP, and up to 8 hex options. It does not check that this process observed that response. The module callback is observe-and-log: it writes a DNSBL log row and increments the `Upstream` counter. Empty `client` is stored as `""` and `_client_ip_from_qstate` turns a falsy address into `127.0.0.1` (`pfb_unbound.py:3903-3915`).
- Scenario: the proxy uid is root (no `--user`) and the unbound user can create names in `--module-dir`. Between `bind` and `chmod` they replace `pfb_upstream.sock` with a symlink to a file root can `chmod`. Or, if the process umask is 0, the socket exists briefly mode `0666` and any local user `sendto`s one datagram. A datagram `{"client":"192.0.2.9","qname":"bank.example","qtype":1,"flags":3,"opts":[[15,"000f..."]]}` is enough.
- Consequence: a directory writer can make root set some other file's mode to `0600` (the mode is fixed, not chosen; setuid bits would be cleared, not granted). Separately, a sender who gets one datagram in can append an `Upstream_Block` row attributed to any IP and any qname, and bump the Upstream counter. After a successful `0600` chmod, only the owner and root can send; the packaged `--user unbound` case means that owner is unbound, who can already write the log as that user. The race still matters when the proxy uid and the directory writer differ.
- What would settle it: a race on FreeBSD `bind` + `chmod` of an `AF_UNIX` `SOCK_DGRAM` path, and the umask of `daemon`/`php` when they start the proxy. `_log_text` / `_csv_row` do escape newlines and markup in the qname and EDE text, so this is a forged but well-formed row, not a broken log line.

### 8. The first upstream query keeps the client's transaction id

- Reach: supported (`--upstream` not on loopback; package and CLI both default to `127.0.0.1:5353`)
- Confidence: suspicion
- Where: `pfb_dns_proxy.py:360` (`forward(wire)` of the original bytes) and `:613-624` (`_ReplyCatcher` accepts the first datagram whose first two bytes match). The SafeSearch chase does use `secrets.randbits(16)` (`:399`).
- What is wrong: the id, the question, and the EDNS options sent to Unbound are the client's. The catcher checks the id and, because the socket is connected, the upstream address and port. It does not check QR, the question name, or that the answer names are in bailiwick. Those bytes are relayed to the client when the module leaves the message alone (`:373-374`).
- Scenario: `--upstream` is a host the attacker can spoof. The attacker sees the client query (same LAN) and sends a UDP reply with that id to the proxy's ephemeral port, source address the upstream.
- Consequence: the client is given the attacker's answer for a name the module allowed. On the default loopback upstream this needs a raw socket on the firewall, which is a stronger position than a client already has.
- What would settle it: whether any supported `--upstream` is off-box, and whether the connected UDP socket on FreeBSD drops a spoofed source port.

### 9. The SafeSearch chase will ship every answer-section RR

- Reach: latent (today only a module-planted CNAME reaches here; the target name comes from the SafeSearch file, not from the client)
- Confidence: suspicion
- Where: `pfb_dns_proxy.py:384-404`. The module then treats "any A or AAAA rrset" as a successful chase (`pfb_unbound.py:7269-7283`) and finishes without replacing the message, so `_answer` encodes `msg.answer` (`pfb_dns_proxy.py:256-260`).
- What is wrong: the chase reply is parsed and `answers` is concatenated in full. There is no check that the reply's question is the target, that the rcode is NOERROR, or that each RR's owner is the target or the CNAME chain. Rdata of types `dnswire._expand_rdata` does not know (SRV, HTTPS, SVCB, RRSIG signer name, and anything else outside `_NAME_LAYOUTS`) keeps whatever compression pointers were in Unbound's packet, and `_answer` copies that rdata into a new packet.
- Scenario: SafeSearch CNAME redirect is on, the module plants `orig CNAME target`, and the chase reply's answer section contains an A for a different name, or an RR whose rdata still has a compression pointer.
- Consequence: the client is given those extra address records as the answer for the name they asked, or a reply with a pointer that no longer points at the name it pointed at in Unbound's packet.
- What would settle it: Unbound's answer-section scrubbing for the synthesized query, and whether any type that shows up in that answer section is absent from `_NAME_LAYOUTS`.

### 10. A chase reply that encodes past 65535 bytes kills the connection with `struct.error`

- Reach: latent
- Confidence: suspicion
- Where: `pfb_dns_proxy.py:545` (`struct.pack("!H", len(reply))`). `struct.error` is not an `OSError`, so the handler's `except OSError` does not catch it. `finally` still drops the client and the slot.
- Scenario: a SafeSearch chase produces a message whose re-encoded form is longer than 65535 (the upstream TCP read is already allowed to be 65535, and the planted CNAME is added). A relayed upstream TCP reply cannot, because it was read with a 16-bit length.
- Consequence: that client connection dies with a traceback in the handler. Other clients continue.
- What would settle it: the maximum encoded size of `[cname, *upstream.answers]` for a 65535-byte chase reply.

### 11. Checked-in bytecode is what the import system will load if it is not older than the source

- Reach: latent
- Confidence: suspicion
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/__pycache__/*.cpython-313.pyc`
- What is wrong: those files are in the snapshot. CPython loads a matching `__pycache__` entry instead of recompiling when the header matches. Today each file's mtime and size fields equal the `.py` beside it, so this is not a second implementation right now.
- Scenario: a later change replaces a `.py` and leaves the `.pyc`, or a `.pyc` is replaced without the `.py`.
- Consequence: the process runs the bytecode, including a copy that no longer matches the source reviewers read.
- What would settle it: whether the PR actually adds `__pycache__` or the snapshot compiler wrote it. This review did not treat the pyc bytes as the source of behavior.

## Inventory

Obligations: (1) outside data cannot change what an interpreter means, (2) a restricted action is authorised at the moment it runs, (3) private data is not left where others can read it, (4) something found in the environment is not trusted just for being there, (5) one party's resource cost is bounded for that party, (6) a parser states its assumptions and survives violations, (7) a check that cannot finish denies.

### E1. Client UDP payload (`_UdpServer.datagram_received` → `resolve`)

- (1) holds for QUERY: QR set or shorter than 12 bytes is dropped (`:334-335`); opcode, qdcount and the 8-RR cap are applied before `dnswire.parse`; a `WireError` becomes FORMERR. Fails for a non-zero opcode: the raw bytes are the message Unbound interprets (candidate 3).
- (5) fails: one source can hold all 512 slots (candidate 2). A parsed QUERY's pointer work is capped (`_MAX_HOPS` 127, `_MAX_NAME` 255).
- (6) holds for `dnswire.parse`: short header, counts that cannot fit, truncated names, forward or looping pointers (`target >= cur`), reserved label types, label or name over 255, rdata that overruns, and name-type rdata whose expanded form does not consume `rdlength` exactly all raise `WireError`. Trailing bytes are ignored on purpose. The opcode bypass never reaches this parser (candidate 3).
- (7) holds: parse failure and module exceptions become FORMERR or SERVFAIL (`:377-382`, `:406-417`). An upstream silence on the QUERY path is SERVFAIL. On the opcode path silence is a drop, which is still no answer.

### E2. UDP source and local address (`proxy_endpoints`, PROXYv2, `module_qstate`)

- (1) holds: the address is parsed with `ipaddress` after stripping a zone id; v4-mapped v6 becomes v4; a family mismatch becomes the unspecified address of the client's family (`:163-176`). `proxyv2.header` packs that result and rejects a mixed family (`proxyv2.py:12-19`). The client does not supply the header bytes.
- (2) holds only as well as the kernel's source address. Group-policy bypass and, if `python_control_legacy` is on, DNS-TXT control (`pfb_unbound.py:7478-7487`, commands include `disable`) trust that string. The proxy does not add a cookie or require TCP. That is the same identity Unbound used. A spoofed UDP source is authorized as that client if the kernel delivers the packet. Not filed as a new hole; it is the existing UDP identity, now copied into the module by `resolve`.
- (4) holds: the address comes from the socket, not from a file.

### E3. TCP and DoT application data (`_tcp_client`)

- (1) holds for a non-zero length that `resolve` parses, same as E1. Fails the "data stays data" bar for length 0, which is interpreted as "do another iteration immediately" (candidate 1), and for a non-zero opcode inside the frame (candidate 3).
- (5) fails: shared connection cap (candidate 2) and unbounded frames per connection (candidate 1). A non-zero length waits, and the idle timer is 30 s, so a slow body is bounded. 128 connections times a 65535-byte body is a bounded allocation.
- (6) holds for `0 < size` and a short or idle client: `IncompleteReadError`, `TimeoutError`, and `OSError` end the connection. Length 0 violates the assumption "a frame blocks until bytes arrive" (candidate 1).
- (7) holds for a failed read or a failed drain: the connection is closed and the slot released in `finally`. A `struct.error` from packing a reply longer than 65535 is not caught (candidate 10); `finally` still runs.

### E4. TCP and DoT peer address

- (1) holds: same `proxy_endpoints` as UDP. The peer is read before `start_tls`, which is the TCP peer; DoT does not take a client certificate, so the identity is the TCP source. That source is not spoofable the way UDP is, once the handshake has completed.
- (2) holds for TCP control and group policy: the peer is the connected client. Legacy TXT control from a remote TCP client is denied unless that peer is loopback.

### E5. DoT handshake

- (2) holds: the cap is checked before `start_tls` (`:523-525`, `:534-536`), and a handshake that exceeds 10 s or fails closes the connection. No client certificate is required; any client who can reach the port and complete TLS 1.2+ gets DNS. That matches the plain listener.
- (3) holds for the key files that `server_context` writes: `TemporaryDirectory` mode `0700`, `os.open` with `O_EXCL` and mode `0600` (`pfsense_dot.py:102-111`). Mode `0600` has no group or other bits for umask to leave set. The directory is removed when `load_cert_chain` returns, including on `DotConfigError`. The key also stays in the `SSLContext` and in the `DotSettings` object the caller keeps for the life of `serve` (`dot` is in scope until `serve` returns). That is the process, not a world-readable file.
- (6) holds: TLS 1.2 is the minimum (`:101`). Cipher suites are the interpreter's defaults. Not checked against the pfSense OpenSSL build.
- (7) holds: a bad certificate, a missing file, a bad port, or a passphrase (`_refuse_passphrase` raises so OpenSSL is not prompted) becomes `DotConfigError`, DoT stays off, and plain DNS still filters (`pfb_dns_proxy.py:696-704`). A passphrase exception is a `DotConfigError`, which `_dot_setup` catches. I did not find a path that serves DoT with a fallback certificate.

### E6. Upstream UDP reply (`_ReplyCatcher`)

- (1) fails open on content: the first datagram with the matching id is the reply (candidate 8). Connected socket limits the source to `--upstream`.
- (4) the reply is trusted as Unbound's. Default upstream is loopback. Off-box upstream is candidate 8.
- (6) a later `dnswire.parse` of a QUERY-path reply raises `WireError`, which `resolve` turns into SERVFAIL. The opcode path does not parse the reply.

### E7. Upstream TCP reply (`_TcpUpstream.__call__`)

- (1) holds for framing: a 16-bit length, then that many bytes, one query at a time, so the next client query cannot consume a previous reply. A reused connection that fails is tried once more; a new connection that fails is not (`:643-659`).
- (6) holds: short read, timeout, and `OSError` close the upstream connection and surface as no reply, then SERVFAIL on the QUERY path.
- The bytes are relayed when the module does not replace the message. Same trust assumption as E6.

### E8. Observer datagram (`serve_observer`, `_upstream_report`)

- (1) holds for JSON structure: `json.loads` errors, `RecursionError`, wrong types, non-u16 numbers, bools, overlong qname, more than 8 options, and non-hex option data become `ValueError` and the datagram is dropped (`:273-287`). `bytes.fromhex` is only called after the length check. The values are still attacker-chosen if the sender is (candidate 7): they become log fields and a counter, not a shell command or a path.
- (2) fails the "authorised at the moment of the chmod and of the accept" bar (candidate 7). Mode ends at `0600`, which the test `test_the_socket_is_private_to_its_owner_and_gone_when_the_proxy_stops` records, but only after `chmod`.
- (4) fails: the path is unlinked and replaced if `lstat` says it is a socket, with a TOCTOU gap; a non-socket is left alone (`:437-444`). A symlink's `lstat` is not `S_ISSOCK`, so a symlink left in place is not removed. A symlink planted after `unlink` can still be the name `bind` or `chmod` uses (candidate 7).
- (5) holds in a weak sense: one datagram is handled synchronously, option count and hex length are capped, and a unix datagram is kernel-limited. No explicit cap before `json.loads`. I did not measure FreeBSD's max `AF_UNIX` datagram.
- (7) holds for a malformed datagram (dropped, first one logged). Fails open for the detection feature itself: if `serve_observer` raises, `serve` logs and continues (`:746-749`), and upstream-block rows are simply never written. The client answer does not depend on this callback (`inplace_cb_query_response` returns `True` and does not change the reply). A callback exception is logged and swallowed (`unbound_shim.py:364-367`), same as a log failure, not a fail-open of DNSBL.

### E9. CLI arguments

- `--listen` / `--port`: operator-controlled. Default listen `127.0.0.1`, default port 53. The package passes every configured interface address plus loopback. No ACL inside the proxy; Unbound's ACL applies only to queries that are forwarded, via PROXYv2. Locally generated FORMERR and sinkhole answers are sent to anyone who can reach the socket. That is the same as the module answering inside Unbound.
- `--upstream`: `parse_hostport` requires `HOST:PORT` with port 1–65535 (`:179-183`). The host is not checked to be loopback. It is passed to `create_datagram_endpoint` / `open_connection`. An operator hostname is resolved by the stack. Not an injection. Off-box is candidate 8.
- `--timeout`: a float the operator sets. A huge value lets one client hold a UDP slot for that long (makes candidate 2 worse). No upper bound in `parse_args`.
- `--module-dir`: trusted as code (candidate 6). `--no-module` does not read it (`boot` is skipped).
- `--user`: empty or unknown fails before bind (`lookup_user`, and the tests cover `""` and an unknown name). A refused `setgroups` / `setgid` / `setuid` raises `DropError` and `main` exits 1 after closing sockets (`:737-740`, `:765-770`). `setgroups([])` clears supplementary groups rather than installing the account's group list; that is a tighter set, not a leftover root group. Order is groups, then gid, then uid.
- `--pfsense-config`: path is the operator's. Default `/cf/conf/config.xml`. Read as the starting uid, before the drop.

### E10. config.xml (DoT)

- (1) holds: ElementTree on this interpreter rejects external entities and aborts DTD amplification over its limit (checked). Internal entities expand only up to that limit. Base64 is `validate=True`. The PEM is not interpolated into a command; it is written to the temp files and handed to OpenSSL.
- (4) assumed: the file is the box config, which root can write. This review did not check whether a less privileged UI field can insert a DOCTYPE. A non-ASCII decimal `tlsport` is accepted (`"٨٥٣".isdecimal()` and `int` of it are true here) and becomes that port. That is operator data, not a client input.
- (7) holds: unreadable, malformed, missing cert, or unloadable key keeps DoT off (E5).

### E11. Files in `--module-dir`

- (4) fails when the process uid is higher than the writers of that directory (candidate 6). The SafeSearch and DNSBL files are read by the module after the drop. A writer of those files chooses sinkhole and CNAME targets. That is the package's trust in `/var/unbound`, now loaded by `exec_module` rather than by Unbound's pythonmod.
- `pfb_unbound.py` was read at the query path, the legacy control path, SafeSearch, the upstream-block logger, and `convert_other`. The rest of the file (about 7700 lines) was not read line by line.

### E12. Environment

- umask: not set by the proxy. It affects the observer socket's mode between `bind` and `chmod` (candidate 7). It does not weaken the DoT key files (mode `0600`).
- `LOG_DIR` `/var/log/pfblockerng`: `ensure_stderr_sink` only checks `os.access(..., W_OK)` and, if that fails, points logging at `sys.__stderr__`. The module then creates `dnsbl.log` and `dns_reply.log` with `WatchedFileHandler` and no explicit mode (`pfb_unbound.py:3438-3459`). Query name and client IP are written there. Assumed: the resulting mode is `0666 & ~umask`. Not checked on a live log directory. Timeouts also log the qname to stderr (`pfb_dns_proxy.py:350-351`, `:362-363`), which `daemon -o` captures in `dns_proxy.log`.
- cwd: `install` chdirs to `module_dir`. `pfb_unbound.py` does not call `chdir`. The observer socket is a relative path, so it is created in that directory (`:747`).

### I4. Text RRs the module builds from the qname (`rr_from_text`)

- (1) holds: `labels_to_text` escapes space and every byte outside `0x21–0x7E`, so the qname is one field in `name ttl IN type rdata`. `rr_from_text` rejects a short line, a non-decimal or oversized TTL, a class other than IN, and a type outside A/AAAA/CNAME/TXT/SOA. A `ValueError` makes `set_return_msg` return false, and `operate` sets `MODULE_ERROR`, which the proxy turns into SERVFAIL rather than forwarding. TXT uses `shlex.split`; a quote that shlex rejects fails closed the same way.
- The CNAME walk compares `convert_other` on shim rdata. `_rr_data` is a 2-byte length plus the rdata `dnswire` stored. Name types are expanded to uncompressed wire names before that (`dnswire.py:242-261`), which is what `convert_other` requires (`pfb_unbound.py:2812-2860`). A compressed pointer left in a CNAME would become `"Unknown"` and be skipped, which would fail open the CNAME-to-blocked-name check. The parser expands those types, so the QUERY path does not leave them compressed. Types outside `_NAME_LAYOUTS` are the gap in candidate 9.

### A1. Bind port 53 and 853

- (2) holds: `bind` runs before `drop_privileges` (`:728-735`). An address that fails is skipped; if none bind, `ListenError` and exit 1. DoT bind failure leaves plain DNS up.
- (7) holds for "no address bound".

### A2. setuid

- (2) holds when `--user` is set: failure raises and the process exits before `boot` if the drop raises, and sockets are closed. When `--user` is omitted, no drop happens (candidate 6). The tests spy the order bind → setgroups → setgid → setuid → boot; that is the code, and it was read, not run.

### A3. DNSBL, SafeSearch, group policy, legacy control

- (2) DNSBL and SafeSearch are not an authorization of the client; they are the filter. They run only for opcode 0 with one question (candidate 3) and only for clients who go through the proxy (candidate 4). Group policy uses the socket address (E2, E4). Legacy control allows only `127.0.0.1`, `::1`, and `::ffff:127.0.0.1`, and it is off unless `python_control_legacy` is set. The proxy's `_unmapped` turns v4-mapped loopback into `127.0.0.1`, which is in that set; a remote mapped address becomes the real v4 address, not loopback.
- (7) a module exception becomes SERVFAIL (deny). A refused resolver move turns the filter off entirely (candidate 5).

### A5. Forward to Unbound

- (2) there is no proxy-side ACL. Forwarding happens when the module returns `MODULE_WAIT_MODULE` or when there is no module, and for every non-zero opcode. Unbound is expected to apply `access-control` to the PROXYv2 address. Locally generated answers never reach that check.
- (5) each forwarded UDP query holds one slot and one socket (candidate 2). The chase sends a second upstream query inside the same slot.

### Pyc and tests

- The `__pycache__` files match the sources' size and mtime (candidate 11). They were not disassembled.
- Tests were read as claims. `test_hostile.py` checks pointer bombs, header-only FORMERR, the UDP inflight cap, a full receive window, and descriptor exhaustion. It does not send a TCP length of 0. `test_connection_limits.py` checks the shared cap, not per source. `test_privilege_drop.py` checks drop order and a bad user name. `test_upstream_observer.py` checks the final mode `0600`, not the window before `chmod`. `test_dot.py` checks the temp-file modes the spy saw.

## Outside my lens

- A qname that is not valid UTF-8 makes `query_info.qname_list` raise inside `get_tld`, and `resolve` turns that into SERVFAIL for that query. Fail-closed, and it is name handling rather than a second principal gaining access.
- Re-encoded answers do not copy the AD bit (`_answer` keeps AA from the message and RD/CD from the query). Relayed upstream bytes keep AD. Synthesized sinkholes therefore do not claim to be validated.
- `setgroups([])` does not install the account's supplementary groups. A later open that needed one of those groups would fail; the drop itself does not keep them.

## Not checked

- Unbound source or the pfSense build: opcode handling, NOTIFY/UPDATE ACLs, and whether `proxy-protocol-port` applies the header address to those opcodes.
- Live modes and owners of `/var/unbound`, `/var/log/pfblockerng`, `dnsbl.log`, and `dns_proxy.log`, and the umask of the `daemon` start.
- FreeBSD `AF_UNIX` `SOCK_DGRAM` maximum datagram size, and a real bind/chmod symlink race.
- OpenSSL cipher list linked into the pfSense Python.
- The rest of `pfb_unbound.py` beyond the functions cited above.
- The test suite was not executed.
- Whether `__pycache__` is a committed tree entry or an artifact of the snapshot; behavior was taken from the `.py` files.
