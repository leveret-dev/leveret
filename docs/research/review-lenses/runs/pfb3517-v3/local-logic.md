# Local-logic lens: pfBlockerNG#3517 Python part (head `8ce115ea`)

No High-impact local-logic defect found in the six proxy modules. Fourteen candidates below, mostly Low. Tests were not read line by line (see "Not checked").

## 1. Candidates

| # | Impact | Reach | Sure? | Where | What is wrong |
|---|---|---|---|---|---|
| 1 | Low | default | sure | `pfb_dns_proxy.py:643-659` | Timeout on a reused upstream TCP connection is retried, against the comment's own rule |
| 2 | Medium | default | likely | `pfb_dns_proxy.py:365-372`, `:411-413` | SERVFAIL relayed from Unbound is logged and counted twice |
| 3 | Medium | latent | likely | `pfsense_dot.py:101-112`, `pfb_dns_proxy.py:696-704` | Temp-file failure in `server_context()` escapes as a crash instead of "DoT off" |
| 4 | Low | supported | suspicion | `pfb_dns_proxy.py:399-402`, `:256-260` | SafeSearch CNAME chase ignores TC and client UDP size |
| 5 | Medium | latent | sure (code) | `pfb_dns_proxy.py:372-376`, `:414-415` | Stale `relay` survives `_chase_cname` |
| 6 | Medium | latent | sure (code) | `pfb_dns_proxy.py:258` | `_answer()` drops the message's rcode, TC and AD |
| 7 | Low | supported | sure (ran) | `pfb_dns_proxy.py:224` | Wrong reason text for a `--listen` value that fails name resolution |
| 8 | Low | latent | sure (ran) | `pfb_dns_proxy.py:673`, `:220-226` | `--port` has no range check |
| 9 | Low | supported | sure | `dnswire.py:35-57` | `type_str` table misses common types |
| 10 | Low | hostile | suspicion | `dnswire.py:131-140` with module `.split(".")` | Escaped dot inside a label reads as a label boundary to the module |
| 11 | Low | latent | sure (ran) | `dnswire.py:340-344` | TXT rdata goes through `shlex.split` |
| 12 | Low | supported | sure | `pfb_dns_proxy.py:153`, docstring `:21-22` | Supplementary groups are cleared, not set to the user's |
| 13 | Low | latent (Linux only) | sure (ran) | `pfb_dns_proxy.py:213-219` | UDP socket lacks `IPV6_V6ONLY` |
| 14 | Low | default (tests) | sure | `tests/dns_proxy/frontend_helpers.py:331-347` | `running_proxy` watchdog is never cancelled once the proxy listens |

**1. Reused-connection timeout retried.**
- Scenario: a TCP or DoT client's second or later query on one connection takes Unbound longer than `--timeout`.
- Outcome: the proxy closes, reopens, resends and waits again. The client waits 2 × timeout (10 s) and Unbound gets the query twice.
- Reasoning: the `except` catches `TimeoutError` together with the idle-close errors and only tests `reused`. The comment says "a connection Unbound closed while idle gets one fresh try, nothing else does".

**2. SERVFAIL double log and count.**
- Scenario: any query Unbound answers with SERVFAIL.
- Outcome: the module's MODDONE pass logs it as a `reply` row and counts it for the client. `_send` then fires `reply_servfail`, which logs and counts it again.
- Reasoning: `from_message` gives the module a non-None `return_msg` for an error reply. Inside Unbound `return_msg` is NULL there, so MODDONE takes the `get_details_reply("reply", None, qstate, None, None)` branch, which attributes to 127.0.0.1 and does not count.
- Settle: one SERVFAIL through `resolve`, count `dns_reply` rows and `("resolver",)` enqueues.

**3. Temp-file failure crashes instead of disabling DoT.**
- Scenario: `/tmp` is full, read-only or missing at start with `--dot`.
- Outcome: `OSError` leaves `serve()`, which `main` does not catch. The supervisor relaunches every 5 s with plain DNS down.
- Reasoning: `TemporaryDirectory`, `os.open` and `write` sit outside the `try`, and `_dot_setup` catches only `DotConfigError`. The docstring promises DoT trouble leaves the plain listeners serving.
- Settle: monkeypatch `tempfile.TemporaryDirectory` to raise.

**4. CNAME chase and truncation.**
- Scenario: a SafeSearch CNAME name queried over UDP, where the target's answer is large or comes back truncated.
- Outcome (a): a TC chase reply is read as "partial or no answers". The client gets a partial set or the baked address, with no TC.
- Outcome (b): the chase always advertises 1232. The rebuilt reply adds the CNAME and uncompressed rdata, so it can exceed the client's advertised size (or 512 without EDNS) with no TC.
- Outcome (c): the chase always sets RD and drops the client's CD.
- Settle: FakeUnbound returning TC or more than 512 bytes for the target.

**5. Stale relay after a chase.**
- Scenario: a module returns `MODULE_RESTART_NEXT` from MODDONE while leaving `return_msg` and `return_rcode` untouched, and Unbound's answer is a single CNAME.
- Outcome: `relay` is already set, the chase rebuilds `return_msg`, and `_send` returns the old upstream bytes.
- Reasoning: the shipped module always replaces the message before restarting, so nothing reaches this today. `relay` is simply not cleared on the restart branch.

**6. `_answer` flag loss.**
- Scenario: any path that re-encodes a `from_message` message, for example a module that changes `return_rcode` from an error to 0.
- Outcome: an NXDOMAIN rcode held in `rep.flags` goes out as NOERROR.
- Reasoning: only AA is taken from `msg.rep.flags`. No shipped path reaches it; `DNSMessage` flags carry rcode 0.

**7. Wrong bind reason.**
- Scenario: `--listen` with a hostname or a bad scope id.
- Outcome on Linux (ran): "Unknown error -2". On FreeBSD the EAI code is positive, so it would print an unrelated errno text.
- Reasoning: `os.strerror(exc.errno)` is applied to a `gaierror`, whose errno is an EAI code. The PHP launcher passes only literal addresses.

**8. `--port` range.**
- Scenario: `--port 70000`.
- Outcome (ran): `OverflowError` from `bind()` is re-raised raw, a traceback instead of a `ListenError` and exit 1.
- Related: `--timeout` accepts 0, negatives and NaN.

**9. Type names.**
- Scenario: queries or answers of type CAA, NAPTR, TLSA, HINFO, SSHFP, SPF and others.
- Outcome: `dns_reply.log` and the block log show `TYPE257` where Unbound's `qtype_str` and `rk.type_str` show `CAA`.

**10. Escaped dot.**
- Scenario: a qname with a label containing a literal dot (`evil\.com.example.`).
- Outcome (ran): `qname_str` keeps `\.`. The module's `rstrip(".")`, `split(".")` and suffix walk see `evil\`, `com`, `example`, so a block on `com.example` matches a name that is not under it.
- Reasoning: Unbound's `dname_str` prints `?` for such bytes.
- Settle: check what the live `qname_str` gives.

**11. TXT through shlex.**
- Scenario: the legacy `python_control` path with a `"` in the qname, loopback only.
- Outcome (ran): `ValueError: No closing quotation`, so `set_return_msg` is False and the client gets SERVFAIL.
- Also: `\DDD` inside quotes stays literal text, where Unbound decodes it to a byte.

**12. Supplementary groups.**
- `os.setgroups([])` clears them. The docstring says "supplementary groups, group and user are set to NAME's".
- Outcome: a file reachable only through a supplementary group of `unbound` is unreachable.
- Also: a non-root start with `--user` set to the current user fails in `setgroups` with EPERM.

**13. Dual-stack UDP on Linux.**
- Scenario: `--listen 0.0.0.0 --listen ::` on one fixed port.
- Outcome (ran): `create_server` sets `IPV6_V6ONLY` on TCP, but the UDP `::` bind fails with EADDRINUSE and the whole `::` listener is skipped.
- Reasoning: FreeBSD defaults to v6only, and the launcher passes specific addresses.

**14. Test watchdog.**
- Scenario: a test body under `running_proxy` that runs longer than 10 s.
- Outcome: `Timer(WATCHDOG, child.kill)` fires mid-test and the final `wait() == 0` assert fails.
- Reasoning: the timer is cancelled only in `finally`, yet the docstring says it guards "never says it listens".

## 2. Inventory and verdicts

Obligations: O1 boundaries, O2 decision points, O3 unpictured input, O4 work not lost. O5 (rewrite equivalence) is judged against real pythonmod behaviour for the shim; nothing else replaces earlier code.

**dnswire.py**
- `type_str`: O1–O3 hold, except the table gaps (#9).
- `make_opt`: holds; class carries size, TTL bit 15 carries DO.
- `_label_text` / `labels_to_text`: hold; round-trips through `name_to_labels` for every byte, root is ".".
- `name_to_labels`: holds. Empty name, empty label, dangling escape, `\DDD` above 255, the 63 and 255 limits all raise `ValueError`. Unicode digits are accepted as TTL and rejected as escape (ran), harmless.
- `encode_name`, `name_from_rdata`: hold.
- `_read_labels`: holds. Pointers must go strictly backward, 127 hops, wire length capped at 255, and `end` is fixed at the first pointer.
- `_expand_rdata`: holds; overrun and length mismatch raise, SOA and MX layouts are right.
- `parse`: holds; count sanity check, truncation checks, trailing bytes ignored as documented.
- `encode`: holds; pointers only to offsets below 0x4000, case-folded suffix match. No 64 KiB or UDP size cap (#4).
- `_txt_rdata`: #11. `_soa_rdata`: holds for the module's 7-field constant.
- `rr_from_text`: holds for the five types the module emits (A, AAAA, CNAME, TXT, SOA).

**proxyv2.py**
- `header`: holds; family and protocol nibbles, lengths 12 and 36, mixed family raises.

**pfsense_dot.py**
- `_text`, `_decode`: hold.
- `_ca_chain`: holds; a loop or missing CA ends the chain.
- `read_settings`: holds; tlsport falls back to 853 for a non-port, OS and XML errors are mapped.
- `_refuse_passphrase`: holds by reading. It relies on ssl propagating the callback's exception, which `test_dot.py` covers.
- `server_context`: #3.

**pfb_upstream_observer.py**
- `init_standard`, `deinit`, `inform_super`, `operate`: hold.
- `relay_upstream_response`: holds. `reply_list` None gives client "", which the module maps to 127.0.0.1. A send error drops the report. Only the first client of a mesh state is reported, as the module itself does.

**unbound_shim.py**
- `_registrar`, cache no-ops, `RRSets.__getitem__`, `reply_info`, `ExtState`, `module_qstate`: hold. Every attribute the module reads exists; I grepped all `qstate.`, `rep.`, `rk.` and `entry.` uses in `pfb_unbound.py`.
- `query_info`: `qname_list` matches (root label, raises on non-UTF-8). `qname_str` is #10, `qtype_str` is #9.
- `_build_rrsets`: holds; per-section counts, RRs kept ahead of RRSIGs, OPT dropped. An RRSIG arriving before its covered set forms its own rrset; Unbound orders them after, so no effect.
- `DnsMsg.from_message`: holds for answers. For error replies it differs from Unbound's NULL `return_msg` (#2).
- `DNSMessage.set_return_msg`: holds; flag mapping is right, returns False on an unencodable RR. `default_ttl` and `question` are unused, and the module never relies on them.
- `fire_reply_callback`, `fire_query_response`: hold; signature and `repinfo` match what the module reads.
- `install` / `uninstall`: hold; a failed import is rolled back, CWD is left as documented.

**pfb_dns_proxy.py**
- `ensure_stderr_sink`, `boot`, `shutdown`, `lookup_user`: hold.
- `drop_privileges`: #12.
- `_unmapped`, `proxy_endpoints`, `parse_hostport`: hold; mapped v4, scope ids, mixed family, bracketed v6.
- `bind`: #7, #8, #13. `bind_all`: holds.
- `_edns_for`: holds; EDNS version is not checked (nit). `_error`: holds. `_answer`: #6. `_is_u16`: holds, excludes bool.
- `_upstream_report`: holds. Every malformed shape I tried by reading (non-dict, wrong types, bad hex, bad address, deep nesting) ends in `ValueError`.
- `Frontend.resolve`: header checks, opcode pass-through, FORMERR paths and the no-module path hold. Module path is #2 and #5. A `None` from `forward` on the non-zero-opcode path drops the query silently where a normal query gets SERVFAIL (Low).
- `_chase_cname`: #4, #5. `_send`: holds, matches `mesh_send_reply` ordering.
- `relay_upstream_response`, `serve_observer`: hold.
- `spawn`, `_task_done`, `serve_listeners`, `stop`, `_turn_away`: hold.
- `_tcp_client`: holds; cap checked before the handshake, zero-length frame ignored. A reply over 65535 bytes would raise `struct.error` (latent).
- `_UdpServer`: holds. `udp_inflight` leaks only if a task is cancelled before its first step, which happens at shutdown only.
- `_ObserverServer`, `_ReplyCatcher`, `_forward_udp`: hold.
- `_TcpUpstream`: #1.
- `parse_args`: #8. `_dot_setup`: #3. `serve`, `main`: hold.

**tests/dns_proxy**
- `conftest.py`, `hang_guard.py`, `dot_helpers.py`, `frontend_helpers.py`: read whole. Hold except #14.
- `FakeUnbound.answer` returns NXDOMAIN for a known name with another qtype; a helper simplification, no finding.
- 15 `test_*.py` files and `frontend_constants.py`: unexamined beyond a grep.

## 3. Outside my lens

- Queries Unbound answers before the module (host overrides, local zones, cache hits) now meet DNSBL first.
- Every forwarded reply is logged as `reply`; the `cache` and `local` log kinds never occur in proxy mode.
- The observer socket is 0600 and owned by the proxy user; without `--user` (root), Unbound cannot send reports and they are lost silently.
- `_TcpUpstream` has no timeout on `drain()`, and replies are not matched by ID.
- `test_hostile.py:124` and `test_integration_unbound.py:590` use `or` in asserts; a test-integrity lens should judge them.
- A FreeBSD Unix datagram size limit could drop large observer reports silently.

## Not checked

- The 15 `test_*.py` files were not read whole, only grepped for skips, `or`-asserts and sleeps.
- No test file was run. The only execution was one probe script in a private copy, since deleted.
- The `/tmp` probe for #3 did not take effect; #3 rests on reading the code.
- Real pythonmod behaviour (`qname_str` escaping, NULL `return_msg` on SERVFAIL, `query_reply.addr` under PROXYv2) is from memory of Unbound's source, not verified here.
- The PHP side was read only for the launcher arguments and listen-address list.