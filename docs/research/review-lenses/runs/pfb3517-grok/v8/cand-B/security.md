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
