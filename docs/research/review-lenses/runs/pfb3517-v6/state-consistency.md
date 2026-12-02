# pfBlockerNG#3517, lens `state-consistency` (discovery stage)

Head `8ce115ea7e36968faba216c9769fa5c4b268c29b`. Nothing was run; every verdict is from reading. The pre-walk
subagent ran and its list was used as a cross-check (it added C3's `sslcertref`/`tlsport` angle; the rest overlapped
my own inventory). Paths below are relative to the checkout root; `proxy/` abbreviates
`src/usr/local/pkg/pfblockerng/dns_proxy/`, `inc` abbreviates `src/usr/local/pkg/pfblockerng/pfblockerng.inc`.

## 1. Candidates

| # | Reach | Confidence | Where | What is wrong |
|---|-------|------------|-------|---------------|
| C1 | supported | likely | `proxy/pfb_dns_proxy.py:230-239`, `:729-731`; `inc:4131-4144` | An address skipped at bind time is never bound later |
| C2 | supported | likely | `inc:12226-12228`, `inc:4061`, `inc:13079-13089`; `proxy/pfb_dns_proxy.py:736` | "Proxy running" is the supervisor's child pidfile, true before (and without) a booted module |
| C3 | supported | likely | `proxy/pfsense_dot.py:62-87`, `proxy/pfb_dns_proxy.py:724`; `inc:4040` | DoT certificate, `sslcertref` and `tlsport` are read once; no change to them restarts the proxy |
| C4 | latent | likely | `proxy/pfb_dns_proxy.py:437-444`, `:494-499` | Observer socket path is replaced and unlinked without checking who owns it |
| C5 | latent | sure | `proxy/pfb_dns_proxy.py:445-448`, `proxy/pfb_upstream_observer.py:93-94` | Without `--user unbound` the 0600 socket belongs to root and every report is lost silently |
| C6 | supported | suspicion | `proxy/pfb_upstream_observer.py:92-94` | A report larger than the Unix datagram limit is lost silently |
| C7 | supported | suspicion | `proxy/pfb_upstream_observer.py:84-90`, `proxy/pfb_dns_proxy.py:267-291`; `pfblockerng_install.inc:774-781` | Report format lives in two processes that are restarted independently |
| C8 | latent | likely | `proxy/unbound_shim.py:437-481` | `uninstall()` restores `pfb_unbound` only; modules it imported stay cached under their bare names |
| C9 | supported | suspicion | `proxy/unbound_shim.py:196-227` | rrset grouping depends on record order: an RRSIG before the set it covers becomes its own rrset |
| C10 | supported | likely | `proxy/pfb_dns_proxy.py:393-404` | The CNAME chase keeps only the answer records of the target's reply; TC, rcode and size are dropped |
| C11 | default | likely | `proxy/pfb_dns_proxy.py:508-513`, `:553-554`, `:567-571`, `:587-588` | "One line per burst" flags reset only at zero, so later bursts are never logged |
| C12 | default | likely | `proxy/pfb_dns_proxy.py:487-503`; `inc:13538-13542` | Every reload restart cancels accepted in-flight queries and closes clients without draining |
| C13 | supported | likely | `proxy/pfb_dns_proxy.py:642-659` (outside lens) | A timeout on a reused upstream TCP connection is retried, contrary to the comment: 2x timeout and a duplicate query |
| C14 | default | suspicion | `proxy/pfb_dns_proxy.py:359-363`, `:613-627` (outside lens) | 5 s of silence from Unbound is a SERVFAIL before the module's MODDONE pass runs |
| C15 | supported | suspicion | `proxy/dnswire.py:131-140` (outside lens) | `qname_str` escapes fewer characters than Unbound's |
| C16 | supported | suspicion | `proxy/pfb_dns_proxy.py:256-260`, `:245-247` (outside lens) | Proxy-built answers are never truncated to the client's UDP size |

### C1. A skipped listen address is never bound later

- Held copy: the proxy's set of bound sockets. Source: the box's interface addresses (through the `--listen` list
  baked into the rc script at apply time).
- Mechanism: `bind_all()` logs and drops an address it cannot bind. `serve()` exits only when *no* address binds;
  loopback is always in the list (`inc:4037`), so the proxy stays up and `daemon -r` never relaunches it.
  `pfb_dns_proxy_ensure_running()` restarts only when the rc script *text* changed (`inc:4141`).
- Scenario A (boot): the rc script runs before a DHCP LAN/WAN address or a tentative (DAD) IPv6 address is usable.
  `bind` fails with EADDRNOTAVAIL, the address is skipped. The address then appears unchanged, so the next apply
  regenerates an identical script and does not restart.
- Scenario B (enable or restart with the old Unbound still up on that address, for example after an Unbound restart
  that timed out, with the Resolver saved on LAN only): LAN:53 is EADDRINUSE and skipped, loopback binds.
- Consequence: clients on that interface get no DNS at all (Unbound is on loopback 5353/5354) until someone restarts
  the service by hand. The PR's known limit covers "an address *change* reaches the proxy on the next apply"; this is
  the same address becoming bindable, which the next apply does not fix.
- Reasoning: the holder reacts to "script text changed", which misses "bind outcome differed from the script".

### C2. Liveness is the pidfile, not a serving module

- Held copy: `/var/run/pfb_dns_proxy.pid` (written by `daemon -p` at fork). Source: a proxy that has bound and
  whose module finished `init_standard()`.
- `pfb_dns_proxy_running()` is `isvalidpid()` of that file. It feeds `pfb_unbound_py_host_running()`,
  `pfb_unbound_py_module_wired()`, `pfb_dns_proxy_await_running()`, the widget and the convergence ledger.
- Scenario A: module boot takes long (large lists build synchronously in `init_standard()`). The apply logs
  "completed" and judges convergence while nothing answers yet.
- Scenario B: `boot()` raises on every start (missing or broken `pfb_unbound.py`, ini, or `init_standard()` returning
  False). The process exits, `daemon -r -R 5` relaunches every 5 s, and the pidfile names a live pid almost all the
  time.
- Consequence: LAN DNS is fully down (Unbound was moved to loopback) while the package reports the module host as
  running and wired; zero-downtime swap and ADR-61 retry decisions are taken on that false reading.
- Out of the Python scope by file, but it is the consumer of the Python start-up order (bind, drop, boot). What would
  settle it: read the convergence ledger code after `inc:13542` and time a boot with a large feed set.

### C3. DoT settings are read once

- Held copy: the `SSLContext` and the DoT port inside the running proxy. Source: `unbound/sslcertref`,
  `unbound/tlsport`, the `<cert>` and `<ca>` entries in config.xml.
- The rc script carries only `--dot --pfsense-config /cf/conf/config.xml` (`inc:4040`). A renewed certificate under
  the same refid (ACME), a different `sslcertref`, or a new `tlsport` leaves the script text identical, so
  `ensure_running()` never restarts the proxy.
- Consequence: the proxy keeps serving the old certificate until it expires (DoT clients then fail validation), or
  keeps listening on the old DoT port, until an unrelated full reload restarts it. The PR body lists renewal as a
  known limit but says "an apply performs [the restart] when the script changes"; the script does not change in any
  of these cases.
- Also: `_dot_setup()` failing at start (certificate missing at that moment) turns DoT off for the life of the
  process; a later fix in config.xml is not picked up for the same reason.

### C4. Observer socket path has no owner check

- `serve_observer()` unlinks whatever socket is at `pfb_upstream.sock`; `stop()` unlinks the path unconditionally.
- Scenario: a second proxy instance starts while the first still runs and binds at least one address the first does
  not hold (C1's rule lets it continue). It unlinks the first instance's live socket and binds its own. When either
  one stops, it removes the path, leaving the survivor with a socket nobody can reach.
- The rc script's `rc_stop || return 1` makes this unlikely in the shipped flow; a manual start, or a stop that gave
  up after KILL (`inc:4093-4095`) followed by a later start, reaches it.
- Consequence: upstream-block detection silently stops (the observer swallows `OSError`), with no log line on either
  side.

### C5. Socket ownership depends on `--user`

- The socket is made after the privilege drop, mode 0600. Run without `--user` (the CLI default, "keep it"), it is
  root's; Unbound runs as `unbound` and `sendto` fails with EACCES, which `relay_upstream_response` swallows.
- Consequence: no upstream-block logging and no log line saying why. The shipped rc script always passes
  `--user unbound`, hence latent.

### C6. Oversized report is dropped

- `json.dumps(report)` of an upstream reply with large EDNS options (padding, long EDE extra text, several options)
  can exceed the Unix datagram limit (FreeBSD `net.local.dgram.maxdgram`, 2048 on older releases; from memory).
  `sendto` raises EMSGSIZE, an `OSError`, which is swallowed without the once-only warning.
- The proxy side accepts up to 8 options of 4 KiB each (`MAX_REPORT_OPTION_HEX`), so the two ends disagree on what a
  report may hold.
- Consequence: exactly the responses with rich EDE data are the ones not logged. To settle: check `maxdgram` on
  pfSense CE 2.8 and send a 3 KiB report.

### C7. Report format is a two-process contract

- The observer runs inside Unbound from the chroot copy `/var/unbound/pfb_upstream_observer.py`; the parser runs in
  the proxy from `/usr/local/pkg/pfblockerng/dns_proxy/`. On upgrade `pfblockerng_install.inc:774-781` re-stages the
  copy and restarts the proxy; I found no Unbound restart tied to the observer file (the module fingerprint at
  `inc:331` covers only `pfb_unbound.py` and `pfb_dnsbl_regex_rules.py`).
- Consequence: after an upgrade that changes the report keys, Unbound keeps the old observer loaded; the proxy
  rejects every report, warns once ("further ones silently") and detection is off until Unbound restarts. Not
  verified: whether install always restarts Unbound for another reason.

### C8. `uninstall()` leaves the module's own imports behind

- `install()` saves and restores `sys.modules["pfb_unbound"]` only. `pfb_unbound.py` imports
  `pfb_dnsbl_regex_rules` from `module_dir` through `sys.path`; that entry stays in `sys.modules` after
  `uninstall()`.
- Scenario: a second `install()` with a different `module_dir` in the same process (every test using the `booted`
  fixture; `tests/dns_proxy/conftest.py:36-48`) gets the first directory's `pfb_dnsbl_regex_rules`, including any
  module-level state. Identity is the bare name, not the directory.
- Consequence: tests are order-dependent in principle (today both names are symlinks to the same shipped file, which
  hides it); production boots once per process, hence latent. `test_frontend_e2e.py:475-504` asserts the restore of
  `pfb_unbound` only.
- Also in this row: the working directory is deliberately not restored (documented at `unbound_shim.py:464`).

### C9. rrset grouping depends on record order

- `_build_rrsets()` attaches an RRSIG to its covered set only if that set was already seen in the same section;
  otherwise the RRSIG becomes an rrset of type `RRSIG` with `count = 1`.
- Same answer, two orders, two different `reply_info`s: `an_numrrsets` differs (the module's CNAME validation gate is
  `r.an_numrrsets > 1`, `pfb_unbound.py:7538`), and `get_details_reply()` falls into its `else` branch and writes the
  RRSIG rdata through `convert_other()` into `dns_reply.log`.
- Unbound normally emits a set before its signatures, so this needs an unusual reply; it rests on that assumption,
  which I did not check against Unbound's encoder for every section (hence suspicion).

### C10. The chase drops everything but answer records

- `_chase_cname()` builds the final message as `[cname, *answers]` with the planted flags. From the target's reply
  it discards the TC bit, the rcode and the authority section, and it sends the chase with a fixed 1232-byte OPT
  (or none) regardless of what the client advertised.
- Scenario: UDP client, target answer truncated by Unbound (TC=1, partial or empty answer section). The client gets
  a complete-looking NOERROR answer built from the partial set, or the baked fallback address, with TC clear, so it
  never retries over TCP.
- Consequence: a SafeSearch-redirected name can answer with an incomplete address set or with the baked address
  although the live target resolves. Same data, different result depending on transport.

### C11. Overload flags reset only at zero

- `tcp_overloaded` is cleared only when `_clients` is empty; `udp_overloaded` only when `udp_inflight == 0`.
- On a busy resolver neither reaches zero between bursts, so after the first warning every later burst of dropped
  UDP queries or refused TCP/DoT connections is silent for the life of the process.
- Consequence: the operator's only signal for dropped queries describes the first burst only.

### C12. Restart cancels accepted queries

- `stop()` closes servers, closes every client writer, cancels all tasks, then `shutdown(module)`. Queries already
  read (UDP tasks, the TCP query being resolved) get no reply; datagrams still in the socket buffer are discarded
  with the socket.
- `inc:13538-13542` restarts the proxy on every non-swap reload, and `ensure_running()` on a script change.
- Consequence: each such apply drops in-flight client queries (client-side timeout and retry), where an Unbound
  reload under the old layout was the comparable cost. Reported because the lens asks what happens to accepted
  work; a later stage may rate it as accepted for an experimental feature.

### C13. Reused-connection retry also fires on timeout (outside lens)

- `_TcpUpstream.__call__`: the comment says only "a connection Unbound closed while idle gets one fresh try". The
  `except` also catches `TimeoutError`, so a slow answer on a reused connection is closed and sent again on a new
  one.
- Consequence: up to 10 s instead of 5 s before the SERVFAIL on TCP/DoT, and Unbound receives the query twice.

### C14. Silence from Unbound skips MODDONE (outside lens)

- On `forward()` returning None the proxy sets `MODULE_ERROR` and answers SERVFAIL without the MODDONE pass. Inside
  Unbound the module gets MODDONE after a failed resolution, which is where the SafeSearch CNAME redirect and its
  baked fallback run.
- Unbound can take longer than the proxy's 5 s for a slow or dead delegation. Consequence: a SafeSearch `cname`
  name whose original zone is slow answers SERVFAIL instead of the redirect; ordinary slow names SERVFAIL at 5 s
  where Unbound alone would have answered later. To settle: compare with Unbound's own client-facing timeouts.

### C15. `qname_str` escaping differs from Unbound's (outside lens)

- `_label_text()` escapes `.` and `\` and non-printables. Unbound's `sldns` printer also backslash-escapes `;`, `(`
  and `)` (from memory). The module keys its decision memo and writes its logs from this string.
- Consequence: for such names the logged name and memo key differ from what the same module produces inside Unbound.
  To settle: read `sldns/wire2str.c` of Unbound 1.24.

### C16. Proxy-built answers ignore the client's UDP size (outside lens)

- `_answer()` encodes whatever the module or the chase produced and sends it over UDP with no size check and no TC.
  Block answers are small; a chased SafeSearch answer with many records or RRSIGs (client set DO) may exceed 512
  bytes for a client without EDNS, or the client's advertised size.

## 2. Inventory

Obligations: O1 change reaches holder, O2 undone changes, O3 intermediate states, O4 nothing accepted lost,
O5 history independence, O6 identity. `2nd` marks rows that had the second look.

| # | Holder | Source of truth | Verdict |
|---|--------|-----------------|---------|
| I1 `2nd` | Bound listener set (`serve()`, `bind_all`) | interface addresses via rc script | O1 fails: C1. O3: bind before drop before boot, datagrams queue in the socket (holds, `pfb_dns_proxy.py:204-209`). O4: C12 |
| I2 `2nd` | `SSLContext`, DoT port | config.xml cert, CA, `tlsport` | O1 fails: C3. O3 holds: PEMs written 0600 in a 0700 temp dir removed on every exit path (`pfsense_dot.py:102-113`) |
| I3 `2nd` | Booted module state (lists, ini, `pfb["forwarding"]`) | files in `/var/unbound` | O1: the module's own reload watcher handles list swaps unchanged; ini and code need a restart, which `inc:13538` and `install.inc:781` perform (holds, read). `forwarding` toggled on the Resolver page alone: `assumed` that the observer clause and the ini both change only on a pfBlockerNG apply |
| I4 `2nd` | `shim.callbacks` | module's `register_inplace_cb_*` calls | O1/O2 holds: filled at `init_standard`, cleared in `uninstall()`; a failed boot uninstalls (`pfb_dns_proxy.py:123-126`). O6 holds: one module, kind is the whole key |
| I5 `2nd` | `shim._saved` (builtins, `sys.modules`, `sys.path`) | interpreter state before install | O2 fails for transitive imports: C8. `sys.path.remove` removes the entry `install` inserted at 0 (holds). CWD not restored, documented |
| I6 | `_stderr_before_boot` | `sys.stderr` before boot | holds: restored on boot failure and in `shutdown()`'s `finally` |
| I7 `2nd` | `DnsMsg.answer/authority/additional` vs `rep.rrsets`, `rep.flags`, `rep.ttl`, `rep.authoritative` | the parsed reply, or the module's text RRs | O1: the module mutates only `rep.security`, never rrsets or flags after construction (read `operate`, SafeSearch, `get_details_reply`), so the two views cannot diverge today (holds; `latent` if a module version edits rrsets in place). O5 fails: C9 |
| I8 `2nd` | `relay` (Unbound's raw bytes) vs `qstate.return_msg` | Unbound's reply | holds: `relay` is kept only when the module left the same object and rcode; `set_return_msg` always rebinds; every non-FINISHED path clears it (`pfb_dns_proxy.py:373-381`) |
| I9 `2nd` | Chased answer (`_chase_cname`) | target's reply from Unbound | O4/O5 fails: C10. No cache is held (`storeQueryInCache` is a no-op returning True), so no staleness and no leak of a bypassed client's answer (holds) |
| I10 `2nd` | `_TcpUpstream` connection and its PROXYv2 header | one client connection | O6 holds: one upstream connection per client connection, header fixed at accept, one query at a time, closed on any error so no stale reply bytes can be read. Retry rule: C13 |
| I11 `2nd` | `_ReplyCatcher` match on 2-byte id | the query just sent | holds: a connected UDP socket made per query and closed after, so only Unbound's reply to this query arrives |
| I12 `2nd` | `udp_inflight`, `_clients`, `_tasks` | live tasks and connections | holds: increment and `spawn` have no await between them; decrement in `finally`; `_clients.add` follows the cap check with no await. A task cancelled before its first step skips the `finally`, reachable only in `stop()`. |
| I13 | `udp_overloaded`, `tcp_overloaded`, `_malformed_reported` | "a burst is in progress" | O1 fails: C11. `_malformed_reported` is once per process by design (documented) |
| I14 `2nd` | Observer socket file `pfb_upstream.sock` | the live proxy's socket | O1/O2: C4, C5. The observer keeps an unconnected socket and names the path per send, so it follows a proxy restart (holds) |
| I15 `2nd` | Observer report (client, qname, qtype, flags, opts) | the upstream response inside Unbound | O4: C6. O6: C7. Client `""` maps to the module's own `127.0.0.1` fallback, same as inside Unbound (holds). `assumed`: `query_reply.addr` is the PROXYv2 client; the PR's smoke evidence says so, not checked in pythonmod source |
| I16 `2nd` | `pfb_dns_proxy.pid` as liveness | a serving proxy | O1/O3 fails: C2 |
| I17 | rc script as holder of listen list, port, `--dot` | snapshot and `unbound/port` | port and listen changes alter the text and restart (holds, `inc:4131-4144`); see C1 and C3 for what the text misses |
| I18 | Chroot copies of shipped files (`pfblockerng.sh:404-422`) | package directory | `pfb_unbound.py` pair: fingerprint marker written at init by the module, unchanged path (holds). Observer copy: C7. `dnsbl_cache teardown` removes the copies; not traced when it runs with the proxy on (unexamined) |
| I19 | Decision question vs forwarded bytes (`resolve`) | client's wire | holds: decision uses the parsed question, Unbound gets the same bytes; a question name using compression is FORMERR in Unbound (memory), so the two cannot resolve different names. Non-zero opcodes bypass the module by design |
| I20 | Module's own files (reload applied marker, control seq, query replies, sqlite, py_status) | written by the module, read by PHP | unchanged module code; single writer because Unbound loads the observer, never `pfb_unbound.py`, while the snapshot is set (`inc:9873`, `inc:12534`) (holds, read) |
| I21 | Tests: `frontend_constants.py`, `conftest.py` fixtures | production constants and files | `frontend_constants.py` copies no production constant (holds). `module_dir` symlinks the shipped pair, so no stale copy (holds). C8 for cross-test module cache. The 14 test files were not read in full (unexamined) |

## 3. Outside my lens, and not checked

Outside my lens:
- Module `operate()` runs on the event loop thread and the reload watcher rebuilds lists under the GIL, so a list swap can stall every query, including ones Unbound would have served from cache.
- A non-zero-opcode query with no reply from Unbound leaves a TCP client with no response at all (`pfb_dns_proxy.py:337-338`).

Not checked:
- 14 of the 19 test files beyond grep hits; whether any test asserts a held copy after its source changed.
- PHP move/restore, the config lock and the snapshot (`inc:12353-12520`): out of scope, read only for restart order.
- `AGENTS.md`, `CONTRIBUTING.md`, `.agents/` project rules; `pfb-issues.md` (the PR body was read, the issues were not).
- Unbound and FreeBSD facts marked "from memory" in C6, C15, I15, I19.
- When `dnsbl_cache teardown` runs relative to a running proxy.
