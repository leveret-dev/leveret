## Candidates

Paths are relative to `src/usr/local/pkg/pfblockerng/dns_proxy/` unless they start with `tests/` or `src/`. Nothing was run; every row is from reading.

| # | Impact | Reach | Sure? | Where | What is wrong |
|---|---|---|---|---|---|
| 1 | High | hostile | likely | `pfb_dns_proxy.py:89`, `:567-573`, `:613-629` | One client can hold the whole UDP capacity. |
| 2 | High | hostile | sure | `pfb_dns_proxy.py:90`, `:523-554` | One client can hold all 128 TCP and DoT slots indefinitely. |
| 3 | Medium | hostile | likely | `pfb_dns_proxy.py:349-351`, `:361-363`, `:377-379`; `unbound_shim.py:78-80` | Remote clients write unbounded lines to an unrotated log. |
| 4 | Medium | hostile | suspicion | `pfb_dns_proxy.py:365-372`, `:536`; `unbound_shim.py:196-227` | All per-query CPU sits on one event-loop thread with no per-client bound. |
| 5 | Medium | supported | likely | `pfb_dns_proxy.py:348-351`, `:360-363`, `:380-382` | An Unbound `deny` (silent drop) ACL becomes a SERVFAIL reply. |
| 6 | Medium | hostile | suspicion | `src/usr/local/pkg/pfblockerng/pfblockerng.inc:12488-12490`; `pfb_dns_proxy.py:530-531` | Any local process can claim any client address to Unbound, or skip DNSBL. |
| 7 | Low | default | sure | `unbound_shim.py:131-140` via `dnswire.py:131-140` | The module now receives raw printable bytes in `qname_str`. |
| 8 | Low | default | likely | `pfb_dns_proxy.py:736`; `unbound_shim.py:448-456` | The module and a new wire parser run outside Unbound's chroot. |
| 9 | Low | latent | sure | `pfb_dns_proxy.py:686`, `:723`, `:734-736` | Without `--user` the proxy imports from an `unbound`-writable directory as root. |
| 10 | Low | latent | sure | `pfb_dns_proxy.py:445-448` | The observer socket is restricted only after it is bound. |
| 11 | Low | latent | sure | `pfb_dns_proxy.py:267-291` | A report's `qname` is not checked to be a DNS name. |
| 12 | Low | hostile | suspicion | `pfb_dns_proxy.py:163-167` | IPv4-mapped sources are folded to IPv4 before the module's loopback and bypass checks. |
| 13 | Low | hostile | suspicion | `pfb_dns_proxy.py:652` | The upstream TCP `drain()` has no timeout. |
| 14 | Low | hostile | suspicion | `pfb_dns_proxy.py:90`, `:646-649` | 128 proxy connections map onto far fewer Unbound TCP slots. |
| 15 | Low | hostile | suspicion | `tests/dns_proxy/test_privilege_drop.py:183-186` | A test makes the module directory world-writable. |

**1. UDP capacity is shared, not per client.**
- Scenario: a LAN client sends about 103 queries per second for unique names under a zone whose servers never answer, or from an address Unbound's ACL drops. Each query holds one of 512 slots and an upstream socket for the 5 s timeout. Every other client's UDP query is then dropped silently at `:567-571`.
- Reasoning: stock Unbound replaces slow queries under load (jostle timeout) and has per-IP rate limits. The proxy sits in front and has neither, so the weaker limit now governs.

**2. TCP and DoT capacity is shared, not per client.**
- Scenario: one host opens 128 connections and sends one small query on each every 29 s, or just the two length bytes followed by a slow body. Each `wait_for` at `:539-540` restarts the 30 s timer. New TCP and DoT clients are closed at accept, so DoT-only clients (Android Private DNS) lose DNS.
- Reasoning: there is no per-source cap, no shorter timeout under pressure and no eviction. The tests pin the global cap only.

**3. Log growth is attacker-paced.**
- Scenario: the flow in candidate 1 writes one "no reply from Unbound" line per query, about 100 lines per second. Any input that makes the module raise writes a full traceback per packet with no 5 s pacing. `/var/log/pfblockerng/dns_proxy.log` fills the log filesystem.
- Reasoning: the PR body lists "not rotated" as a limit, but not that a remote client sets the rate. The cap and malformed-report warnings are once per burst; these are not.
- What would settle it: find an input that makes `operate()` or `dnswire.parse(upstream_reply)` raise. The module swallows the errors I traced, so the traceback path is unproven.

**4. One event-loop thread carries all per-query CPU.**
- Scenario A: a client queries, over TCP, an attacker-run zone that returns answers near 64 KiB with thousands of records. Each reply is fully parsed in Python and regrouped by `_build_rrsets`, then the module's CNAME pass runs.
- Scenario B: a client opens and drops DoT connections in a loop. Each handshake signs on the loop thread; only concurrency is capped, not churn.
- Outcome in both: every client's DNS stalls, including UDP.
- What would settle it: time `resolve()` on a 64 KiB reply, and time a handshake loop.

**5. `deny` turns into a reply.**
- Scenario: an admin sets a network to "Deny" in the Resolver's access lists. A spoofed or real query from that network for an unlisted name gets no answer from Unbound, and the proxy sends SERVFAIL after 5 s.
- Outcome: the resolver reveals itself, reflects to spoofed sources, and each such query costs a slot (candidate 1) and a log line (candidate 3).
- Reasoning: the PR's known limit covers block answers before the ACL. It does not cover silence becoming an answer.

**6. Loopback trust on ports 5353 and 5354.**
- Party: any local process, or anything on the box that can be made to connect to loopback (on-box proxies, a port forward to 127.0.0.1).
- Gain: on 5353 it writes its own PROXYv2 header, so it passes Unbound's ACL as any client and forges the query log. On 5354 or 5353 it resolves with no DNSBL, and nothing appears in `dnsbl.log`.
- Reasoning: before this PR Unbound's only listener ran the module. Nothing authenticates the proxy to Unbound.
- What would settle it: check the generated pf rules and whether any NAT or redirect rule can target these ports.

**7. `qname_str` is no longer sanitised.**
- Unbound's `dname_str` (from memory, not verified here) turns every byte other than alphanumerics, `-`, `_` and `*` into `?`. The shim passes `, " ' < > & ; | $` and backticks raw, plus `\.`, `\\` and `\DDD` escapes.
- Scenario: a client queries `<svg/onload=…>.blocked.example`, or a name with commas, under a wildcard-blocked zone or with reply logging on.
- Reasoning: the two log writers I read (`_log_text`, `_csv_row`) escape this. Other consumers of the name are unexamined: user regexes, the query and control channels, sqlite, and the PHP pages that act on a logged name.

**8. Lost chroot confinement.**
- Unbound runs the module inside `chroot /var/unbound`. The proxy does `chdir` only, then runs the same module plus the new hand-written parser as `unbound` on the real filesystem.
- Gain for an attacker who finds a parser or module bug: the whole filesystem as `unbound`, instead of the chroot.
- What would settle it: confirm pfSense's `unbound.conf` sets `chroot:`.

**9. Root is kept by default.**
- `/var/unbound` goes first on `sys.path` and stays there, so later top-level imports resolve there too. The shipped rc script always passes `--user unbound`; only another launcher or a manual run meets this.

**10. Observer socket permissions race.**
- Between `bind` and `chmod` the socket has the umask's mode, and `chmod(path)` follows a symlink swapped in. Both need write access to `/var/unbound` or a permissive umask. Setting the umask around `bind` would close it.

**11. Reports accept any `qname` string.**
- Up to 1024 characters, including newlines, reach the module's `query_response` handler, along with an arbitrary `client`. Only uid `unbound` or root can send, so this is forged upstream-block rows by a same-uid process.

**12. IPv4-mapped sources.**
- `::ffff:127.0.0.1` on an IPv6 listener would become `127.0.0.1` for the legacy `python_control` check and the Group Policy bypass list. I believe the FreeBSD stack drops mapped sources on the wire; I did not verify it.

**13. Upstream `drain()` can wait forever.**
- If Unbound stops reading, the handler stays there holding a client slot, because a client disconnect does not cancel it. Kernel buffers probably absorb one 64 KiB query, so reach is doubtful.

**14. Unbound's TCP limit is reached first.**
- All upstream connections come from 127.0.0.1. Unbound's `incoming-num-tcp` (default 10 per thread, from memory) is far below 128. One client with a few dozen connections could make other clients' TCP and DoT queries time out to SERVFAIL well before the proxy's own cap.
- What would settle it: read the generated `unbound.conf` and Unbound's behaviour at the limit.

**15. World-writable test directory.**
- A real process then imports `pfb_unbound.py` from it. Another local user on a shared CI host could swap the file in that window and run code as the dropped test user. The import happens after the drop, so not as root.

## Inventory

**Entry points**

| Row | Verdict |
|---|---|
| UDP datagram from a client (`:565`) | Header checked before parsing; responses dropped, so no reflection loop; FORMERR is header-only. Fails obligation 5 (candidates 1, 3, 5). |
| TCP stream from a client (`:515`) | Framing bounded to 64 KiB; a 0–11 byte frame is dropped without desync; stalled writers dropped after 30 s. Fails obligation 5 (candidate 2). |
| DoT handshake and stream (`:536`) | Cap checked before the handshake, 10 s deadline, TLS 1.2+, failures caught as `OSError`. Churn unbounded (candidate 4). |
| Unbound's reply, UDP (`:599-610`) | Connected socket, so only 127.0.0.1:5353 can answer; ID match; ICMP error gives SERVFAIL. Holds. |
| Unbound's reply, TCP (`:642-659`) | One query at a time; every error closes the connection, so no stale reply is matched to a later query. Missing drain timeout (candidate 13). |
| Unbound's reply content (Internet-derived) | Parse failure is caught and gives SERVFAIL. CPU cost in candidate 4. |
| Observer datagram (`:267-291`) | Types, sizes, option count and hex length bounded; recursion and oversized integers caught. `qname` free-form (candidate 11); sender limited to uid `unbound` by socket mode (candidate 10). |
| `config.xml` (`pfsense_dot.py`) | Root-owned and read before the drop. Base64 validated; CA chain loop guarded; port validated. Holds. |
| `/var/unbound` contents | Imported after the drop, same uid as before the PR. Candidates 8 and 9. |
| CLI arguments | PHP shell-quotes each address; port and upstream are validated or constant (`pfblockerng.inc:4036-4061`). Holds. |
| `pwd` lookup for `--user` | Unknown or empty name exits before binding. Holds. |

**Interpreters**

| Row | Verdict |
|---|---|
| `dnswire.parse` and `_read_labels` | Assumptions checked in turn: size (counts against length), termination (pointers strictly backwards, 127 hops), label type, name length 255, rdata bounds, trailing bytes ignored. All hold for queries; cost is constant thanks to the 8-record cap. |
| Parser differential, proxy against Unbound | The proxy forwards the client's own bytes, so the name judged is the name resolved. The one divergence I found, a compression pointer in the question, is something I believe Unbound rejects (unverified here); if so no bypass. Non-QUERY opcodes skip the module, but Unbound answers NOTIMP. |
| Name text round trip (`labels_to_text`, `name_to_labels`) | Injective; no whitespace survives, so `rr_from_text`'s `split` cannot be shifted by a name. Holds. |
| `rr_from_text` and `shlex` for TXT | Input is module text; a bad quote raises `ValueError`, giving MODULE_ERROR and SERVFAIL. Holds. |
| `proxyv2.header` | Addresses come from the kernel; families are unified; the header is packed binary. Client data cannot alter it; a client-sent PROXY signature parses as opcode 1 and travels behind ours. Holds. |
| `json.loads` of reports | Holds, see entry row. |
| TLS key load | Passphrase callback refuses; 0700 directory with 0600 files, removed on exit; all before the drop. Holds. |
| Module decision (`operate`) | Any exception, a non-FINISHED state, a second restart or a failed `set_return_msg` gives SERVFAIL. Obligation 7 holds. An NXDOMAIN block at MODDONE is not relayed raw, because the rcode comparison at `:373` catches it. |
| Log lines (`shim._log`) | Names are escaped and cannot carry a newline. Volume in candidate 3. |

**Restricted actions**

| Row | Verdict |
|---|---|
| Binding port 53 and 853, reading the key | Done as root, then `setgroups([])`, `setgid`, `setuid` in the right order; a refusal exits. Holds. The drop is not verified afterwards (nit). |
| Sending observer reports | Socket mode 0600, candidate 10. |
| Speaking PROXYv2 to Unbound | Not authorised beyond loopback (candidate 6). |
| Legacy `python_control` from loopback | The module checks `q_ip`; the proxy supplies the socket peer (candidate 12). |
| Group Policy bypass | Keyed on the socket peer; UDP source spoofing is as before the PR. No new gap found. |

## Outside my lens

- The SafeSearch chase always advertises a 1232-byte EDNS size, and proxy-built answers are never truncated for UDP.
- When the module edits `return_msg` in place at MODDONE, the unchanged raw bytes are still relayed (`:373-374`).
- Module file paths resolve differently outside the chroot (functional side of candidate 8).
- CH-class queries such as `version.bind` now reach the module.

## Not checked

- PHP, rc and UI code beyond the launch line and the Unbound clause; pf rules; whether IPv4 ACL grants survive the move.
- PHP consumers of logged names (candidate 7), and the module's control, query and reload file channels.
- Unbound and pythonmod C behaviour, all quoted from memory: `dname_str`, compressed question names, `incoming-num-tcp`, which address pythonmod reports under PROXYv2.
- Permissions of `dns_proxy.log` as `daemon -o` creates it, and the umask the module's files get.
- Test files beyond a pattern scan and the test names; `test_integration_unbound.py`'s Docker use was not read.