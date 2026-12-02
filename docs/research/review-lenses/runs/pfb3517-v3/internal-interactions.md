## Candidates

| # | Impact | Reach | Sure | Where | What is wrong |
|---|---|---|---|---|---|
| 1 | High | supported | likely | `pfb_dns_proxy.py:353-358` | DNSBL now decides before Unbound's local data and cache |
| 2 | Medium | supported | likely | `pfb_dns_proxy.py:360-363`, `:613-627` | Unbound's silence becomes a 5 s SERVFAIL, so an ACL `deny` client is answered |
| 3 | Medium | default | likely | `pfb_dns_proxy.py:15`, `:625`, `:653-659` | A lookup that takes Unbound over 5 s is now SERVFAIL |
| 4 | Medium | latent | sure (PHP side) | `pfblockerng.inc:4061` | PHP never passes `--no-module`; the on/off mode in #3515 is not wired |
| 5 | Low | default | sure (probed) | `pfb_dns_proxy.py:365-372`, `:411-413` | An upstream SERVFAIL is logged twice and counted twice |
| 6 | Low | default | sure | `unbound_shim.py:7-10`, `pfb_dns_proxy.py:411` | `cache` and `local` rows vanish from `dns_reply.log` |
| 7 | Low | default | sure (probed) | `dnswire.py:35-57`, `:85` | Type names missing from the table log as `TYPEnn` |
| 8 | Low | supported | sure (proxy side, probed) | `pfb_dns_proxy.py:360-363` | SafeSearch CNAME redirect is lost when the original name gets no reply |
| 9 | Low | supported | suspicion | `pfb_dns_proxy.py:90` | 128 client connections against Unbound's `incoming-num-tcp` |
| 10 | Low | supported | suspicion | `pfb_dns_proxy.py:399-402`, `:256-260` | SafeSearch chase ignores the client's UDP size |
| 11 | Low | supported | suspicion | `pfb_dns_proxy.py:95-96`, `pfb_upstream_observer.py:91` | Observer report can exceed the Unix datagram limit |
| 12 | Low | latent | suspicion | `pfb_dns_proxy.py:104-108` | `ensure_stderr_sink()` leaves a root logging handler behind |
| 13 | Nit | supported | likely | `dnswire.py:340-344` | TXT text goes through `shlex.split` |
| 14 | Nit | hostile | suspicion | `dnswire.py:131-140` | `qname_str` alphabet may differ from pythonmod's |

**1. Decision order.**
- Scenario: admin has a Host Override for a name that is on a feed, or TLD Allow, regex or IDN blocking is on and LAN hosts use a local domain such as `home.arpa`.
- With the module inside Unbound, local-zone, local-data and cache hits are answered before `operate()`; the module only logs them through `inplace_cb_reply_local` / `_cache`.
- In the proxy every query runs `operate(NEW)` first, so that name now gets the sinkhole or NXDOMAIN.
- The PR's known limits name only "DNSBL runs before the ACL".
- Settles it: a real Unbound with `local-data` for a listed name, queried in both modes.

**2. Silence from Unbound.**
- Scenario: a client under ACL `deny`, or any query Unbound drops (ratelimit, jostle).
- Before: no answer. Now: SERVFAIL after 5 s, one `no reply from Unbound` line per query in the unrotated `dns_proxy.log`, a `servfail` row with the client address, and a UDP slot (cap 512) held for 5 s.
- A flood from a denied source would fill the cap and drop other clients' UDP queries.
- Settles it: integration test with `access-control: X deny`.

**3. Timeout.**
- Scenario: cold-cache recursion or a slow forwarder takes 6–10 s. The stub used to keep waiting or retry and get the answer; now it gets SERVFAIL at 5 s.
- The rc line at `pfblockerng.inc:4061` passes no `--timeout`, so 5 s is what ships.
- On a reused TCP upstream a read timeout is retried on a fresh connection, so the wait is 10 s.

**4. `--no-module`.**
- The amended #3515 says pfB-DNS on with DNSBL off loads no module. `grep` finds no `no-module` in any PHP, shell or XML file.
- The rc script always passes `--module-dir /var/unbound` and starts on the snapshot alone, which can persist with DNSBL off (the "abandoned restore" comment at `pfblockerng.inc:4050`).
- Suspicion on top: if `/var/unbound/pfb_unbound.py` or its ini is gone in that state, `boot()` raises, `main()` catches only `DropError` and `ListenError`, and `daemon -r` relaunches every 5 s with the Resolver still moved.
- Settles it: whether DNSBL-disable removes those files.

**5. SERVFAIL counted twice.**
- Probe, upstream reply rcode 2: `enqueue [('resolver',), ('resolver',)]`, and two rows, `reply,...,ServFail` and `servfail,...,ServFail`.
- Cause: `return_msg` is built from the SERVFAIL reply, so MODDONE logs and counts; `_send` then fires `reply_servfail`, which logs and counts again.
- Inside Unbound `return_msg` is NULL there, so MODDONE logs an uncounted `resolver` row (my reading of the module, not probed).
- A REFUSED reply is also logged as `reply,...,Refused` and counted; inside Unbound a refused client never reaches the module.

**6. `cache` / `local` rows.**
- Every forwarded answer is logged `reply` by MODDONE; the shim never fires the cache or local callbacks.
- The TTL column also changes meaning: the `cache` branch in `get_details_reply` no longer runs.
- Not checked: which PHP report filters read that column.

**7. Type names.**
- Probe: NAPTR logs `reply,TYPE35,TYPE35`. Unbound prints `NAPTR`, `CAA`, `TLSA`, `SPF`, `HINFO`, `LOC`, `SSHFP` and so on.
- Module logic compares only names that are in the table, so the effect is the log columns in `dns_reply.log` and `dnsbl.log`.

**8. SafeSearch with a silent original.**
- Probe: `duck.example` silent, target resolvable, gives rcode 2 with no answers.
- The proxy sets `MODULE_ERROR` and skips MODDONE. Inside Unbound, MODDONE runs with no `return_msg`, and `safesearch_cname_redirect` plants the CNAME and restarts.
- The Unbound half is my reading of the module, not run.

**9. TCP connection counts.**
- Each client connection keeps one upstream TCP connection open. pfSense's default `incoming-num-tcp` is 10 per thread (from memory, not checked here).
- Past that, an upstream connect is accepted by the kernel but not read, so the query is SERVFAIL after 5 s.
- Settles it: 30 idle DoT clients against a pfSense-default Unbound.

**10. Chase size.**
- `_chase_cname` asks with a 1232-byte OPT whenever the client sent any OPT. `_answer` never truncates or sets TC, and a truncated chase reply is used as if complete.

**11. Report size.**
- The proxy accepts 8 options of 4 KiB each, far above any `net.local.dgram.maxdgram`. A send that is too large is an `OSError`, silently dropped, so that upstream block is not logged.
- Padded replies from a DoT forwarder carry roughly 1 KB of hex.
- Settles it: the sysctl value on pfSense 2.8.1 and a real report size with forwarding over TLS.

**12. Root logging handler.**
- Where `/var/log/pfblockerng` is not writable (CI), `ensure_stderr_sink()` adds a root handler that `shutdown()` never removes.
- Later tests in the same xdist worker then find the module's own `basicConfig(filename=...)` a no-op.
- Settles it: a `tests/dns_proxy` test followed by `tests/test_pfb_unbound*.py` in one process.

**13. TXT parsing.**
- The legacy `python_control` reply echoes the query name. A `"` or `'` in it raises in `shlex.split`, giving `MODULE_ERROR` and SERVFAIL instead of the "not authorized" TXT.
- Needs loopback and `python_control_legacy`.

**14. Name escaping.**
- The shim escapes only `.` and `\`. sldns also escapes `;` `(` `)`, and if pythonmod uses `dname_str`, everything outside `[A-Za-z0-9-_*]` becomes `?`.
- Log rows and regex or IDN matching would then see different text for odd names. `_log_text` already covers markup.
- Settles it: Unbound's `pythonmod/interface.i`.

## Inventory

Obligations: O1 consumers, O2 same job elsewhere, O3 facts forced to agree, O4 other settings, O5 shared state.

| Row | Other side read | Verdict |
|---|---|---|
| Shim injected names (`__all__`) | `pfb_unbound.py` TYPE_CHECKING list, `stubs/python` | O3 holds: `test_unbound_shim.py:59` fails when the module needs a name the shim lacks; my diff found none missing. |
| `module_qstate`, `mesh_info`, `ReplyAddr` | `get_q_ip`, `get_q_ip_comm`, `_gp_bypassed`, `_client_ip_from_qstate` | O1 holds: addresses are unmapped strings, `.next` ends the walk, `repinfo.addr` is present. |
| `DnsMsg`, `reply_info`, `RRSets`, `rr_data` | `get_details_reply`, `get_o_type`, `convert_*`, CNAME walk, `_ss_answer_*` | O1 holds: 2-byte length prefix, RRs before RRSIGs, past-the-end reads None, minimum TTL. |
| `DNSMessage.set_return_msg`, `rr_from_text` | every text RR the module builds (A, AAAA, CNAME, SOA, TXT) | O1 holds for the first four; TXT is candidate 13. |
| `query_info.qname_str`, `qtype_str` | name and type consumers, log writers | Candidates 7 and 14. |
| `resolve()` state machine | `operate()` NEW and MODDONE, `safesearch_cname_redirect` | Relay-or-rebuild rule holds (identity plus rcode check). Candidates 1, 5, 8. |
| `fire_reply_callback` | `inplace_cb_reply*` | Candidates 5 and 6. |
| Cache no-ops (`storeQueryInCache`, `invalidateQueryInCache`) | SafeSearch plant, the issue #3508 bypass | O1 holds: Unbound hosts no module, so nothing cached skips the decision. |
| Forwarders and timeout | Unbound behaviour, rc arguments | Candidates 2, 3, 9. |
| Observer report format | `_upstream_report`, `inplace_cb_query_response`, PHP observer gating | Fields and types agree. `SOCKET` and `OBSERVER_SOCKET` are tied only by a comment (O3). Candidate 11. Client attribution not checked. |
| CLI | rc generator `pfblockerng.inc:4027-4062` | `--listen`, `--port`, `--upstream`, `--module-dir`, `--user`, `--dot` match. Candidate 4. |
| `pfsense_dot` | `config.xml` cert, ca and tlsport keys | Read as root before the drop. pfSense's own fallback for a missing certificate not checked. |
| Working directory and file channels | module's relative paths, PHP writers | O5 holds: `install()` chdirs to `/var/unbound`, and `setgid(unbound)` keeps the 0640 control file readable. |
| `sys.stderr`, logging, builtins, `sys.modules` | module init, root `tests/conftest.py` | Restored on shutdown, except candidate 12. |
| Privilege drop | file ownership against Unbound-hosted mode | Not examined: which user the module runs as inside Unbound, and ownership of existing sqlite and marker files after a toggle. |
| Ports 5353 and 5354 | PHP constants, proxy default, tests | `test_unbound_clause_shape.py` reads the PHP-pinned clause, so those agree. The proxy default equals the PHP constant by convention only; the rc script always passes `--upstream`. |
| Tests | helpers, constants, root conftest | `reset_pfb_globals` applies harmlessly. Module-name collisions under xdist not checked. |

## Outside my lens

- PHP treats "pid alive" as "module wired", so a proxy crash-looping in `boot()` looks running.
- `sys.path.insert(0, module_dir)` puts the `unbound`-writable `/var/unbound` first for every later lazy import (process already unprivileged).
- `_log_entry_direct` sleeps up to 1 s on the event loop when the log pipeline is down.
- Server-side `start_tls` depends on the ClientHello not having reached the `StreamReader` yet.
- The firewall's own DNS is down whenever the proxy restarts or is still loading lists.

## Not checked

- Whether pythonmod's `query_reply.addr` is the PROXYv2 client inside the observer; the PR says it was verified live.
- Whether pfSense 2.8.1 ships Python 3.11 or later, which `start_tls` needs.
- PHP report readers of `dns_reply.log`, and the PHP, rc and UI code beyond the launcher and predicates.
- The 19 test files: I read `conftest.py`, `frontend_constants.py`, `hang_guard.py`, `test_unbound_clause_shape.py` and the first part of `frontend_helpers.py` and `test_integration_unbound.py`; the rest I did not open.
- No project test file was run; pytest is not installed here. Evidence for 5, 7 and 8 is one standalone script booting the real module through the shim.

Side effect to know about: the probe created `/var/log/pfblockerng/py_error.log` on this host and a temp directory under `/tmp`. Both are removed, the private copy is deleted, and the checkout is unchanged.