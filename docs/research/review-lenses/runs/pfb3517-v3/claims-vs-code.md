Discovery finished for lens `claims-vs-code`. Nothing was run and nothing was changed. Paths are relative to the checkout; `P/` = `src/usr/local/pkg/pfblockerng/dns_proxy/`, `T/` = `tests/dns_proxy/`.

## 1. Candidates

| # | Impact | Reach | Sure | Where | What is wrong |
|---|---|---|---|---|---|
| 1 | Medium | default | sure | PR body vs issue #3515; `pfblockerng_dnsbl.php:2873`; `pfblockerng.inc:4061` | "Fixes #3515", but the amended issue is not delivered. |
| 2 | Medium | latent | sure | `P/pfb_dns_proxy.py:18,25-28,687,736`; `T/test_no_module.py` | `--no-module` is shipped and tested but undisclosed and never launched. |
| 3 | Medium | default | suspicion | PR body "Evidence" | Evidence cites other commits than the reviewed head. |
| 4 | Low | supported | sure | `P/pfb_dns_proxy.py:21-22,149-155` | Docstring says supplementary groups are set to NAME's; code clears them. |
| 5 | Low | default | sure | `P/pfb_dns_proxy.py:15,642-659` | `--timeout` and the "one fresh try" comment do not hold for TCP upstream. |
| 6 | Low | hostile | likely | `P/unbound_shim.py:1-5,168-181`; `P/dnswire.py:131-140` | Shim's `qname_str` does not mirror pythonmod for unusual bytes. |
| 7 | Low–Medium | default / hostile | likely | `P/pfb_dns_proxy.py:350,362,621`; `T/test_hostile.py:1` | "One log line" does not hold for Unbound silence. |
| 8 | Low | default | likely | `P/pfb_dns_proxy.py:48-49,508-513,553-554,568-570,587-588` | "One log line per burst" is really one line until the count reaches zero. |
| 9 | Low | default | likely | `P/pfb_dns_proxy.py:207-208` | "None is lost while the module boots" is unbounded as written. |
| 10 | Low | default | sure | `P/pfb_dns_proxy.py:27,337-338` | "Silence is a SERVFAIL" is false for non-QUERY opcodes. |
| 11 | Low | hostile | sure | PR body "Known limits" | "DNSBL runs before the ACL" is understated. |
| 12 | Low | default | suspicion | `T/test_privilege_drop.py:34,207,255` | The only real privilege-drop tests skip unless run as root. |
| 13 | Low | default | likely | `P/pfb_dns_proxy.py:4`; `T/test_integration_unbound.py:3-4` | "Cache … sees the client" has no evidence. |
| 14 | Nit | hostile | sure | `P/dnswire.py:201-202` | "A loop is impossible by construction" is false in letter. |
| 15 | Nit | latent | likely | `P/unbound_shim.py:66-70` | `sec_status_secure = 4` does not match Unbound 1.2x. |
| 16 | Nit | — | sure | several | Small wording mismatches. |

Scenario and reasoning per row:

1. **Issue not delivered.**
   - The issue (owner decision 2026-10-18) requires a top-level pfB-DNS tab, a toggle independent of DNSBL, no checkbox on the DNSBL page, a renamed setting, and the mode "pfB-DNS on, DNSBL off".
   - The head has the checkbox on the DNSBL page under key `dnsbl/pfb_dns_proxy`, and no pfB-DNS tab file exists under `src/usr/local/www/pfblockerng/`.
   - The rc line never passes `--no-module`, so the on/off mode cannot be reached.
   - The PR body describes the old placement ("directly below DNSBL Group Policy"), so body and code agree with each other but not with the issue.
   - Two issue verification bullets have no test: the tab render, and "pfB-DNS on, DNSBL off". The 16 smoke tests cover neither.
2. **Undisclosed dead mode.** The PR body never mentions `--no-module`. A grep for it in `*.inc`, `*.php`, `*.sh` and `*.xml` under `src` finds nothing. About 320 test lines plus integration cases cover a mode that no product path starts.
3. **Evidence for another commit.**
   - Gates are quoted at `7d2b3b7fa`; bot findings are "fixed" on `30aab4ad1`; the head is `8ce115ea7`.
   - The smoke and UI run IDs carry no commit.
   - "Every step … has a red→green proof that an independent gate re-executed" and "gate records map each one" have no artefact in the checkout.
   - The snapshot has no history, so this cannot be settled here. Settle with: `git log 7d2b3b7fa..8ce115ea7 -- src tests`.
4. **Supplementary groups.** `os.setgroups([])` clears the groups, and the test asserts `Groups: []`. If the named user depends on a supplementary group for `/var/log/pfblockerng` or `/var/unbound`, the proxy loses that access, which Unbound's own `initgroups` drop would keep. Also "root to root … changes nothing" is false: root's supplementary groups are dropped.
5. **TCP upstream timing.**
   - Connect, the 2-byte length and the body each get a full timeout, and `drain()` has none.
   - The comment "a connection Unbound closed while idle gets one fresh try, nothing else does" is false: any failure on a reused connection, including a timeout, is retried.
   - A slow name on a reused connection is therefore sent twice and the client waits at least 2× the timeout. A SafeSearch chase adds another forward.
   - The test `..._closed_while_idle_is_reopened_once` asserts only the reopen, not the "nothing else" half.
6. **`qname_str` mismatch.**
   - From memory, Unbound's `dname_str` prints `?` for every byte outside `[A-Za-z0-9-_*]`.
   - The shim emits printable bytes 0x21–0x7E raw (`,` `"` `|` `;` `/`) and the rest as `\DDD` or `\.`.
   - A client querying `a,b"c.listed.example` gives the module a different string than inside Unbound. That string goes into log rows, decision-memo keys, regex and TLD matching, and the RR text handed to `DNSMessage`.
   - CSV quoting in `_csv_row` contains the log-field case.
   - Settle by reading `dname_str` in `util/data/dname.c` and `dnameAsStr` in `pythonmod/interface.i`.
7. **Per-query warnings.**
   - Every unanswered query writes a warning carrying the query name. The comment "the caller says so once" means once per query.
   - While Unbound restarts (every apply), or for names Unbound cannot answer within 5 s, each client query adds a line.
   - The body states that `dns_proxy.log` is not rotated, so a client can grow it without bound.
8. **Overload latches.** A resolver that always has at least one long-lived TCP or DoT client never re-arms the TCP warning, so later overloads are silent. The UDP latch has the same shape. The existing test only covers the fully drained case.
9. **Boot-time queue.** The UDP receive buffer and the TCP backlog of 100 are finite, and booting the module with large lists takes seconds or more. Queries overflow during boot, and those that survive are answered after the client has given up.
10. **Opcode path.** A packet with a non-zero opcode is forwarded unparsed in both modes, and no reply from Unbound returns `None`, so it is dropped rather than answered SERVFAIL. The `resolve` docstring's "a hostile packet costs a constant" also ignores that such packets each cost an upstream round trip.
11. **Known limit understated.** The body says a refused client "still receives block answers for listed names". From `operate()`, a refused client also gets SafeSearch answers and NXDOMAIN, noAAAA NODATA, and the baked SafeSearch address. Each decision also writes a log row for a client Unbound would refuse.
12. **Skipped evidence.** The rest of the suite states "fail, never skip". If CI runs unprivileged, "binds, then drops root to unbound, then boots" rests only on the mocked order test. Settle with a CI log showing the skip count.
13. **Cache claim.** No test in the directory asserts anything about cache behaviour for the proxied client. A second point, not checked for consequence: Unbound keeps a plain non-PROXY listener on loopback 5354 (`T/test_unbound_clause_shape.py:128`), which answers local processes without DNSBL.
14. **Pointer loop.** A pointer may target earlier labels that run forward into the same pointer (`\x01a` at 12, `C0 0C` at 14). The loop ends only through the 255-octet and 127-hop caps. Bounded, so no behaviour consequence.
15. **Enum value.** Unbound has `sec_status_secure_sentinel_fail = 4` and `secure = 5`. The module only writes `security` and the shim never reads it. The test compares against the repo stub, not Unbound.
16. **Wording.**
    - Module docstring and argparse say "issue #3512"; this is #3515.
    - `test_block_answer_keeps_the_client_case_clears_rd…` asserts that RD is copied (the query has RD=0), not cleared.
    - "Exits 1 only when no address binds" omits the `DropError` and boot-failure exits.
    - The observer and the body say "RAW upstream response", but only flags and EDNS options are sent. That is sufficient for the module's handler.

## 2. Inventory

Obligations: O1 checked against code, O2 whole range, O3 outside code, O4 delivered and disclosed, O5 mutual agreement, O6 verification.

| Statement | Verdict | Reason |
|---|---|---|
| Body: standard library only | holds | Imports of all six files are stdlib. |
| Body: launched through `pfb_python.sh` | holds | `pfblockerng.inc:4061`. |
| Body: runs shipped module unchanged, with reload, control and query channels | holds in code; byte-identity unexamined | Watchers start in `init_standard` and paths are relative to the working directory, which `install()` sets. No history to diff. |
| Body: TCP and DoT capped, cap before handshake, handshake timeout | holds | Cap check precedes any await; `start_tls(..., ssl_handshake_timeout=10)`; one `_clients` set for both. |
| Body: passphrase key refused, no prompt | holds | Password callback raises `DotConfigError`; tested. |
| Body: bind, then drop to `unbound`, then boot | holds; see 4 and 12 | Order in `serve()`; rc passes `--user unbound`. |
| Body: unbindable address skipped, exit only when no plain address binds, DoT error keeps plain up | holds | `bind_all`, `_dot_setup`. |
| Body: observer over a 0600 socket, module's own handler, real client | holds on the proxy side; client attribution unexamined | Handler reads only flags, options, qname, qtype and client, all reported. What `query_reply.addr` yields under PROXYv2 could not be checked offline. |
| Body: setting on DNSBL page, key `dnsbl/pfb_dns_proxy` | true of code, fails O4 and O5 | Row 1. |
| Body: 16 smoke tests passed | count holds, run unexamined | 16 test functions in `tests/smoke/test_smoke_dns_proxy.py`. |
| Body: gates, red→green, 7-model review, UI 2 passed, redirect probe | unexamined | Row 3; the redirect probe is "not committed". |
| Body: known limits | partly | Row 11. |
| Issue scope 1: caps, handshake timeout, `password=`, three named tests | holds | `test_dot.py:183`, `test_safesearch.py:173`, `test_hostile.py:374,387`. |
| Issue: Unbound only on `127.0.0.1:5353` | deviates, disclosed | Body states `port: 5354` plus 5353 on both loopbacks. |
| Issue: tab, independent toggle, on/off mode | not delivered | Row 1. |
| Proxy docstring: options and defaults | holds | `parse_args`. |
| Proxy docstring: `--user` paragraph | partly | Row 4; the unknown-user ordering holds. |
| Proxy docstring: `--no-module` paragraph | partly | Row 10; the rest holds (no boot, no chdir, no observer socket). |
| Proxy docstring: upstream blocks paragraph | holds | `serve_observer` does chmod 0600, replaces a stale socket, logs one error line on `OSError`. |
| Proxy docstring: per-address bind and exit | holds | Row 16 wording only. |
| Proxy docstring: `--dot` paragraph | holds | `pfsense_dot.read_settings`; TLS 1.2 minimum; `enablessl` not read. |
| Proxy docstring: limits | partly | Numbers hold; row 8. |
| Constant comments (30 s idle, 60 s asyncio default, 8 RRs, qname 1024) | holds | Unbound's default is 30000 ms; worst-case escaped name is 1013 characters. |
| `_error`, `_send`, `from_message` descriptions of Unbound | holds from memory | Match `error_encode`, `mesh_send_reply` and the ACL refuse reply; not checked against source. |
| `resolve` docstring | partly | Row 10. |
| `_chase_cname` docstring | holds | Same forward closure, single MODDONE pass, a second restart yields SERVFAIL. |
| `_forward_udp`, `_TcpUpstream` comments | partly | Rows 5 and 7. |
| `bind` docstring | partly | Row 9. |
| Shim: "mirrors Unbound 1.2x" | partly | Rows 6 and 15; event, state and PKT constants match from memory. |
| Shim: `rr_from_text` covers what the module emits | holds | The module emits A, AAAA, CNAME, TXT and SOA only. |
| Shim: `module_env` only forwarded | holds | No `env.` use found in the module. |
| Observer docstring | holds | Non-blocking send; `OSError` swallowed; pass-through `operate`. |
| `pfsense_dot` docstrings | holds | 0700 directory, 0600 files, removed on both outcomes. |
| `proxyv2` docstring | holds | Layout matches section 2.2. |
| `dnswire` docstrings | partly | Row 14. |
| Test module docstrings | partly | Rows 7, 12 and 13. |
| Individual test names | sampled about 15 of roughly 200 | Mismatches in rows 5 and 16; the rest are unexamined. |

## 3. Outside my lens / Not checked

Outside my lens (one line each, not probed):
- `Frontend.stop()` does not await TCP handlers; module `deinit` joins up to 3 × 5 s while the rc stop kills at 5 s.
- The proxy's fixed 5 s SERVFAIL may be shorter than Unbound's own resolution time for slow names.
- A truncated or error reply to the SafeSearch chase is treated as "no address".
- The proxy is not chrooted, so the module's absolute paths resolve on the host rather than in `/var/unbound`.

Not checked:
- PHP, rc and UI behaviour beyond the lines cited.
- Byte-identity of `pfb_unbound.py` and `pfb_dnsbl_regex_rules.py`.
- Any live, CI or gate evidence.
- Unbound source for rows 6 and 15 and for the `_error`/`_send` descriptions.
- Most test bodies.