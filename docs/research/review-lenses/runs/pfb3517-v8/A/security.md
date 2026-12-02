# Security lens, run A: pfBlockerNG#3517 (Python part)

Paths are relative to the checkout. `P` = `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py`,
`S` = `.../dns_proxy/unbound_shim.py`, `W` = `.../dns_proxy/dnswire.py`, `D` = `.../dns_proxy/pfsense_dot.py`,
`O` = `.../dns_proxy/pfb_upstream_observer.py`, `INC` = `src/usr/local/pkg/pfblockerng/pfblockerng.inc`,
`M` = `src/usr/local/pkg/pfblockerng/pfb_unbound.py`.

Nothing was run. The pre-walk subagent succeeded; its list was used as a cross-check only.

## 1. Candidates

### C1. The module answers before Unbound's access control sees the client
- Reach: `supported` (any network the proxy listens on that Unbound's ACL does not allow) / `hostile`. Confidence: `likely`.
- Where: `P:353-359` (`resolve` runs `MODULE_EVENT_NEW` before any forward), `P:380-382`, `INC:3977-4015`
  (the proxy binds every address the Resolver was bound to, all addresses of the box for `all`).
- What is wrong: inside Unbound the python module only ever ran for queries that had passed `access-control`.
  In the proxy the module decides first, and Unbound's ACL is consulted only for queries the module defers
  (through the PROXYv2 source). A client that Unbound would refuse or silently drop gets every module-made
  answer.
- Scenario: a host on a network outside the Resolver's ACL (a routed or VPN subnet not allowed, an explicit
  `deny`/`refuse` entry, or WAN where a firewall rule lets port 53 in) sends `A blocked.example`. The proxy
  returns the sinkhole address or NXDOMAIN; for an unblocked name Unbound answers REFUSED or nothing.
- Consequence: a party the admin excluded can enumerate which names are on the block lists (answer versus
  REFUSED/SERVFAIL is an oracle for list membership), gets SafeSearch and block answers, writes entries into
  `dnsbl.log` and the per-feed counters and the reply database with its own or a spoofed address, and uses the
  box as a UDP responder. `deny` (drop silently) no longer holds for any query (see C4).
- Reasoning: no ACL or allow-list exists anywhere in `P`; `client_ip` is passed to the module only as data.
  Assumed, not read: that Unbound applies `access-control` to the PROXYv2 source (Unbound documentation, from
  memory).
- Would settle it: run the proxy in front of an Unbound with `access-control: <client> refuse` and query a
  blocked name from that client.

### C2. One source can hold all 512 UDP slots: queries that Unbound does not answer cost 5 s each
- Reach: `hostile` (also met by any client with a broken upstream). Confidence: `likely`.
- Where: `P:565-573` (shared cap, drop when full), `P:613-629` (`_forward_udp` waits `timeout`, 5 s),
  `P:89`.
- What is wrong: the cap is global, not per source, and each slot is held until Unbound answers or 5 s pass.
  About 103 packets per second that Unbound answers slowly or not at all keep the table full for everyone.
- Scenario: a single LAN host (or spoofed sources, UDP needs no handshake) sends queries for names under a zone
  whose servers do not respond, or sends from an address Unbound's ACL drops (`deny`), or sends non-QUERY
  opcodes that Unbound leaves unanswered (`P:337-338` forwards them unparsed). Every packet holds a slot and an
  upstream socket for 5 s.
- Consequence: all other clients' UDP queries are dropped at `P:567-571` for as long as the attacker keeps up a
  rate that a single host produces trivially. Unbound alone degrades far more gracefully (its own request list
  and jostle logic); the proxy puts a hard 512 gate in front of it.
- Reasoning: `udp_inflight` is decremented only in `_handle`'s `finally`, after `resolve` returns; nothing
  shortens the wait for a source that already holds many slots.

### C3. One source can hold all 128 TCP/DoT slots
- Reach: `hostile`. Confidence: `sure` for the mechanism.
- Where: `P:523-525`, `P:536-546`, `P:85`, `P:90-91`.
- What is wrong: the 128-connection cap is shared by plain TCP and DoT on every address and has no per-address
  share. A connection is kept as long as each read completes within 30 s; there is no limit on a connection's
  lifetime or on the number of connections from one address.
- Scenario: one host opens 128 TCP connections and sends nothing (30 s each, then reconnects), or sends two
  length bytes and then one valid query every 29 s (held forever), or opens 128 DoT connections and never
  starts the handshake (10 s each).
- Consequence: every further TCP and DoT client is closed at accept (`_turn_away`). DoT-only clients lose DNS
  completely; UDP clients lose the TCP fallback for truncated answers. The cost to the attacker is 128 idle
  sockets.
- Reasoning: `_clients` is one set; `tcp_overloaded` only rate-limits the log line.

### C4. A client Unbound deliberately does not answer gets a SERVFAIL from the proxy
- Reach: `supported` (ACL action `deny`, Unbound rate limits) / `hostile`. Confidence: `likely`.
- Where: `P:347-352`, `P:360-363`, `P:380-382`.
- What is wrong: silence from Unbound is turned into a SERVFAIL reply and a warning line. Unbound stays silent
  on purpose for `access-control: ... deny` and when `ip-ratelimit` drops a query, so that it does not answer
  spoofed or abusive sources.
- Scenario: packets with a spoofed source inside a denied network, or a rate-limited client.
- Consequence: the box answers sources the admin told it never to answer (reflection toward spoofed victims,
  one reply per packet, and confirmation that a resolver is there); each such packet also holds a UDP slot for
  5 s (C2) and writes a log line (C5).
- Would settle it: Unbound with `access-control: X deny` behind the proxy, query from X.

### C5. Client-driven log lines without a bound
- Reach: `hostile`. Confidence: `likely`; the missing rotation is `assumed`.
- Where: `P:350`, `P:362` (one warning per unanswered query), `P:378` (a full traceback per failing query),
  `P:468` (one error per failed UDP task), `S:78-80`, `INC:4061` (`daemon -o /var/log/pfblockerng/dns_proxy.log`).
- What is wrong: the overload and malformed-report messages are deliberately limited to one line per burst
  (`P:427-429`, `P:508-512`, `P:568-570`), but the per-query warning, the traceback and the task error are not.
- Scenario: the traffic of C2 or C4: up to about 100 lines per second, each carrying a name of up to about 1 KiB
  in escaped form.
- Consequence: `/var/log/pfblockerng/dns_proxy.log` grows by megabytes per minute until `/var/log` (a small or
  RAM disk on many pfSense installs) is full, which stops the other logs on the box. I found no rotation for
  this file: the only mention in `src/` is the constant at `INC:3566` (searched `*.inc`, `*.php`, `*.sh`,
  `*.xml`).
- Reasoning: the name is escaped by `_label_text` (`W:131-140`), so a line cannot be forged; the defect is
  volume only.

### C6. Unbound's loopback ports trust every local process
- Reach: `hostile` (a local unprivileged process on the firewall). Confidence: `likely`.
- Where: `INC:12488-12490` (`port: 5354` plain, `interface: 127.0.0.1@5353`, `proxy-protocol-port: 5353`),
  `P:613-629`, `P:642-654`.
- What is wrong: Unbound accepts a PROXYv2 header from anyone who can reach `127.0.0.1:5353`, and serves plain
  DNS on `127.0.0.1:5354` with no module in it.
- Scenario: any process on the box queries port 5354, or sends its own PROXYv2 header to 5353 naming any client
  address.
- Consequence: DNSBL, SafeSearch and group policy are bypassed for that process, its queries appear in
  Unbound's log under an address of its choosing, and it passes Unbound's ACL as that address. Before the
  change a local process could reach only the filtered Resolver.
- Reasoning: no secret or peer check exists between the proxy and Unbound; the trust is the loopback address
  alone (`INC:3548-3551` says so).

### C7. `--module-dir` goes first on `sys.path` for the life of the process; root is kept unless `--user` is given
- Reach: `latent` (the generated rc script always passes `--user unbound`, `INC:4061`). Confidence: `likely`.
- Where: `S:448-456`, `P:686`, `P:734-736`.
- What is wrong: `install()` puts `/var/unbound` at `sys.path[0]` and leaves it there until shutdown. Every
  later import in the process (the module's own imports and lazy standard-library imports) is looked up there
  first. `--user` is optional and defaults to keeping root.
- Scenario: the proxy is started without `--user` (the documented default, `P:19`), by hand, by a future
  caller or by a test harness. `/var/unbound` is owned by the `unbound` user, so whoever controls that account
  (a compromised Unbound) drops `pfb_unbound.py`, `pfb_dnsbl_regex_rules.py` or a file named after any
  standard-library module that is imported late.
- Consequence: code of the `unbound` account runs as root.
- Reasoning: with `--user unbound` the importing process already has that uid, so nothing is gained; the
  exposure is the default plus the unconditional path insert.

### C8. Observer socket: open between `bind` and `chmod`, and `lstat`/`unlink`/`bind` is not atomic
- Reach: `latent`. Confidence: `suspicion`.
- Where: `P:437-448`.
- What is wrong: the socket exists with the mode the umask gives until `os.chmod(path, 0o600)` runs; the
  stale-socket check and the unlink are separate path lookups.
- Scenario: the proxy is started with a permissive umask (a shell with `umask 0`, a different supervisor). A
  local process sends a report during the window, or wins the race after `unlink` and binds its own socket at
  the path, so that `bind` fails and detection is off, or so that it receives Unbound's reports (client address
  and query name of every forwarded query).
- Consequence: forged upstream-block log entries and counters, or a leak of who asks for what. Under the rc
  script's umask (022) other users cannot write to the socket, and the directory is writable only by `unbound`
  and root, so today the parties who can do this already own the account.
- Would settle it: the umask `daemon(8)` runs the proxy with on pfSense, and the mode of `/var/unbound`.

### C9. Observer reports are trusted for `qname` and `client` without validation
- Reach: `latent` (the sender must write to a 0600 socket owned by `unbound`). Confidence: `likely`.
- Where: `P:275-280`, `P:288-291`, `M:2695-2696`, `M:3497-3498`.
- What is wrong: `qname` is accepted as any string of 1 to 1024 characters (newlines, commas, control
  characters) and is never checked to be a presentation name; `client` may be the empty string, which the
  module's logging turns into `127.0.0.1`.
- Scenario: anything running as `unbound` other than the observer script sends a datagram with
  `"qname": "x\n<forged log record>"` or `"client": ""`.
- Consequence: forged lines in the module's logs and reply database (which the GUI parses), and upstream-block
  events attributed to the firewall itself.
- Reasoning: the proxy passes the string to `shim.query_info` unchanged; `W.name_to_labels` is not applied.

### C10. Hostile packets are now parsed, and the module run, outside Unbound's chroot
- Reach: `default` (whenever the proxy is on). Confidence: `suspicion`.
- Where: `P:149-157`, `P:734-736`, `INC:4061`.
- What is wrong: the module used to run inside Unbound, which pfSense runs chrooted in `/var/unbound`. The
  proxy runs the same module plus a new wire parser and a TLS server as the `unbound` user with the whole
  filesystem visible, and holds the DoT private key in memory.
- Scenario: any flaw in the module, the codec or the TLS stack that a client can reach.
- Consequence: what such a flaw yields is the `unbound` account on the full filesystem rather than inside the
  chroot. This is a loss of containment, not a flaw by itself.
- Would settle it: whether pfSense's Unbound really runs chrooted with the python module inside (not read).

### C11. The proxy accepts a compressed query name, including a pointer into the header
- Reach: `hostile`. Confidence: `suspicion`.
- Where: `W:215-227` (any backward target is accepted, offsets 0 to 11 included), `P:342`, `P:353-360`.
- What is wrong: for the question name the only pointer rule is "strictly backwards", so a name at offset 12
  may point into the 12 header bytes, whose ID and flag bytes the client chooses. Unbound's query parser rejects
  compression in a query name (from memory: `query_dname_len`), so the two sides disagree on what the packet
  means.
- Scenario: a query whose QNAME is `C0 00` with header bytes chosen to spell labels. The module decides on a
  name that Unbound will never accept.
- Consequence: I found no bypass: when the module defers, the same bytes go to Unbound, which answers FORMERR.
  What remains is that the module logs, counts and answers names that are not valid queries, and that the
  proxy's echo of the question (`P:253`, `P:260`) is built from header bytes. Filed because a parser that
  accepts more than the resolver behind it is where bypasses come from.
- Would settle it: Unbound's source for query-name parsing, and a search for a name form the proxy reads as
  one name and Unbound as another.

### C12. Proxy-built answers are not limited to the client's UDP size
- Reach: `supported` (SafeSearch CNAME names over UDP). Confidence: `suspicion`.
- Where: `P:399-402` (the chase always advertises 1232 through `make_opt`), `P:256-260`, `P:584`.
- What is wrong: the chase asks Unbound with a 1232-byte EDNS size whatever the client advertised, and the
  proxy sends the combined answer without truncation or TC.
- Scenario: a query without EDNS (512-byte limit) for a SafeSearch CNAME name, source address spoofed.
- Consequence: a reply of up to about 1.2 KiB for a query of about 30 bytes, to an address the sender chose;
  larger than Unbound itself would send to that client.

### C13. Test helper creates a 0777 module directory and the proxy imports from it
- Reach: `latent` (the root-only tests, on a shared host or CI runner with other local users). Confidence: `likely`.
- Where: `tests/dns_proxy/test_privilege_drop.py:181-193` (`_module_dir_for_any_user`), used by the real-drop
  tests started at `:214`.
- What is wrong: `tempfile.mkdtemp` followed by `chmod(0o777)` without the sticky bit, then `pfb_unbound.py` is
  copied in and the proxy, started as root, imports it after dropping.
- Scenario: another local user replaces `pfb_unbound.py` (rename is allowed in a 0777 directory) between the
  copy and the import.
- Consequence: that user's code runs as the account the test drops to, and its output decides the test.

### C14. DoT key material is written to the default temp directory, and survives a kill
- Reach: `latent`. Confidence: `suspicion`.
- Where: `D:102-113`.
- What is wrong: the private key is written as a file under `tempfile.gettempdir()` (honours `TMPDIR`) and is
  removed only by the context manager.
- Scenario: the proxy is killed (the rc script sends KILL after 5 s, `INC:4091`) or the box loses power while
  `load_cert_chain` runs.
- Consequence: `pfb-dot-*/key.pem` stays on disk. It is root-only (0700 directory, 0600 file), so only a later
  backup, image or root-readable-by-others mistake exposes it.

## 2. Inventory

Obligations: 1 meaning, 2 authorisation, 3 privacy, 4 environment trust, 5 cost bound, 6 parser assumptions,
7 failure denies. "holds" names what makes it hold.

| # | Row | Verdicts |
|---|-----|----------|
| E1 | Client UDP datagram, `P:565-588` | 1 holds: bytes go only to `resolve`, `struct`, the codec. 5 **fails**: C2. 6 see E4. 7 holds: a module exception becomes SERVFAIL (`P:377-381`). |
| E2 | Client TCP stream, `P:515-554` | 5 **fails**: C3; per-connection memory holds (one frame of at most 65535 bytes, replies one at a time, `drain` bounded to 30 s). 6 holds: a zero or short frame is dropped at `P:334`. 7 holds: every error closes the connection and frees the slot in `finally`. |
| E3 | DoT handshake and TLS, `P:535-536`, `D:97-113` | 2 holds: server-only context, TLS 1.2 minimum. 5 **fails** with E2 (C3); handshake bounded to 10 s. 7 holds: a handshake error is an `OSError` and closes. `assumed`: that `start_tls` raises an `OSError` subclass on timeout (asyncio, from memory). |
| E4 | Query header and codec, `P:334-344`, `W:198-293` | 6 holds for size and termination: 12-byte check first, `qdcount == 1`, at most 8 other records, name at most 255 octets, at most 127 pointer hops, every offset checked against the packet length. 6 **suspect** for structure: C11. 1 holds: names reach the module only as escaped text (`W:131-140` leaves no whitespace or control byte), so the text records the module formats (`M:7632-7645`) cannot gain a field; `rr_from_text` splits on whitespace only. |
| E5 | Non-QUERY opcode, `P:337-338` | 1 holds: forwarded as the client's bytes behind the proxy's own header. 5 fails with C2. `assumed`: Unbound answers NOTIMPL. |
| E6 | Module decision before forward, `P:353-382` | 2 **fails**: C1. 7 holds: any state other than FINISHED is SERVFAIL. |
| E7 | Reply from Unbound over UDP, `P:599-629` | 4 holds: the socket is connected to the upstream address, so the kernel drops other senders; the ID check is then only a sanity check. 6 holds: `W.parse` errors are caught at `P:377`. 7 holds: silence or an error is `None`, then SERVFAIL. Side effect: C4. |
| E8 | Reply from Unbound over TCP, `P:632-664` | 4 holds: one upstream connection per client connection, closed on any timeout, so a late reply cannot be matched to the next query or another client. No ID check; `assumed` Unbound answers in order. |
| E9 | Relay decision after MODDONE, `P:365-374` | 1 holds: read `M:7600-7693`; the module blocks at MODDONE by `set_return_msg` (new object) or by a non-zero `return_rcode`, both detected. `assumed` for the parts of `M` not read. |
| E10 | CNAME chase, `P:384-404` | 1 holds: the target comes from the module's own record; random 16-bit ID; forwarded under the client's identity so Unbound's ACL applies. 5 holds: exactly one extra upstream query. Size: C12. |
| E11 | PROXYv2 header, `proxyv2.py:1-19`, `P:163-176` | 1 holds: fixed-length binary fields from `ipaddress` objects. 4: an IPv4-mapped source is rewritten to IPv4 (`P:163-167`); on the appliance the proxy binds explicit addresses only (`INC:3977-4015`) and kernels drop mapped sources on the wire, so a client cannot become `127.0.0.1` this way. `assumed` for the kernel. The receiving side: C6. |
| E12 | Observer socket and reports, `P:267-291`, `P:420-456`, `O:80-99` | 2 holds while the mode is 0600 (checked by `tests/dns_proxy/test_upstream_observer.py:328-340`); window: C8. 6 holds for size and type (every field type-checked, option count and length bounded, `RecursionError` caught); **fails** for content: C9. 5 holds: one callback per datagram, one warning in total. 7 holds: a socket that cannot be made turns only the logging feature off. |
| E13 | Privilege drop, `P:142-157`, `P:723-736` | 2 holds: groups, then gid, then uid, all before the module is imported; an unknown user fails before anything is bound; a refused call exits 1. Default without `--user`: C7. Containment: C10. |
| E14 | Module import and `chdir`, `S:437-460` | 4: C7. With `--user unbound` holds, because the directory's owner is the process's own uid. |
| E15 | `config.xml` and the key, `D:62-113` | 3 holds: error texts carry the refid and the path, never the PEM; files are 0600 inside a 0700 directory, created with `O_EXCL`. Leftover: C14. 4 holds: `config.xml` is root's file, read before the drop. 7 holds: an unusable certificate turns DoT off and never falls back to a self-signed one. |
| E16 | Logging, `S:78-92`, `P:350`, `P:362`, `P:378`, `P:468` | 1 holds: names are escaped. 5 **fails**: C5. 3: client names and addresses go to a root-written log; mode `unexamined`. |
| E17 | Command line, `P:670-693`, `INC:4027-4062` | 1 holds: addresses pass `is_ipaddr` and `escapeshellarg`, the port is range-checked digits; the rest are constants. |
| E18 | Listening sockets, `P:204-239` | 2 holds: bound as root before the drop, explicit addresses. 7 holds: no address bound exits 1. |
| E19 | Tests, `tests/dns_proxy/*` | Loopback binds only (the integration Unbound uses host networking but `interface: 127.0.0.1` and refuses everything except `127.0.0.0/8`, `test_integration_unbound.py:80-97`); no `shell=True`; keys are generated per run under pytest's temp directories. Defect: C13. `test_hostile.py` and `test_connection_limits.py` were grepped, not read whole: `unexamined` for whether they assert the global caps as the intended behaviour. |

## 3. Outside my lens, and not checked

Outside my lens:
- `P:21-23` says supplementary groups are "set to NAME's"; `P:153` empties them (`os.setgroups([])`). The
  dropped process lacks any supplementary group the `unbound` account has.
- `P:334`: a query with QR set is dropped silently over TCP too, so that client waits for its own timeout.
- `W:10-20` in the docstring versus Unbound: the proxy does not escape `;`, `(` and `)` in names, Unbound's
  `qname_str` does; a module rule or log consumer keyed on the escaped form sees a different string.

Not checked:
- Unbound's behaviour was taken from memory throughout: ACL on the PROXYv2 source, silence for `deny`, NOTIMPL
  for other opcodes, rejection of compressed query names.
- `pfb_unbound.py` was read only at `2655-2700`, `7318-7362`, `7384-7412`, `7474-7500`, `7528-7548` and
  `7600-7705`; its other uses of the client address and the name were grepped, not traced.
- The mode and rotation of `/var/log/pfblockerng/dns_proxy.log`, the ownership of `/var/unbound`, and the umask
  of the service on a real pfSense.
- The PHP and rc parts beyond `INC:3540-3580`, `3960-4160` and `12180-12520`.
- Test files other than the lines quoted; nothing was executed.
