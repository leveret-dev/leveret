# Focused review: lens `claims-vs-code`, run A

Target: pfBlockerNG/pfBlockerNG#3517 at `8ce115ea7`, Python part (`src/usr/local/pkg/pfblockerng/dns_proxy/`,
`tests/dns_proxy/`). Paths below are relative to the checkout root; `dns_proxy/` abbreviates
`src/usr/local/pkg/pfblockerng/dns_proxy/`.

Pre-walk subagent ran and its list was used as a cross-check (items 1, 2, 3 of it became C9, C8, C16).
Nothing was executed; every verdict rests on reading.

## 1. Candidates

### C1. Issue's mode "pfB-DNS on, DNSBL off" is not delivered; `--no-module` ships unused and undisclosed
- Reach: `supported` (spec mode). Confidence: `sure` for the wiring, `likely` for the spec reading.
- Where: `dns_proxy/pfb_dns_proxy.py:18,25-28,687,736`; launcher `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4061`.
- What: the issue (#3515, "Modes" table and Verification "WHEN pfB-DNS is on and DNSBL is off THEN clients resolve
  through the proxy ... no DNSBL decision is made, and Unbound loads no Python module") asks for a mode in which the
  proxy runs without the module. The Python side implements it (`--no-module`, with tests in `test_no_module.py`), but
  the generated rc command line never passes `--no-module` (`grep -rn "no-module\|no_module" src --include=*.inc
  --include=*.php --include=*.sh` returns nothing). The PR body says the opposite of the issue: the toggle lives on the
  DNSBL page "directly below DNSBL Group Policy", and "disabling DNSBL ... restores" the Resolver.
- Scenario: operator wants the proxy with DNSBL off. Disabling DNSBL restores the Resolver; no code path starts the
  proxy with `--no-module`.
- Consequence: a spec'd mode is absent in the product, while about 320 test lines and a documented CLI flag describe it
  as if it were live. The PR body does not mention `--no-module` at all (delivered, not disclosed), nor that the
  issue's amended UI decision (own "pfB-DNS" tab, independent toggle, "DNSBL page no longer carries the checkbox") is
  not implemented (asked for, not delivered). The docstring's "pfB-DNS with DNSBL off" names a feature this PR does
  not have.
- Settles it: whether the issue amendment (dated 2026-10-18) is meant for this PR or a follow-up; the PR body should
  say so either way.

### C2. `--timeout` is not the wait before SERVFAIL on TCP/DoT; a timed-out reused upstream connection is retried
- Reach: `default` (any TCP/DoT client when Unbound is slow). Confidence: `sure` (by reading).
- Where: `dns_proxy/pfb_dns_proxy.py:15` (docstring "wait for Unbound before answering SERVFAIL (default 5)"),
  `:642-659`, comment at `:657` ("a connection Unbound closed while idle gets one fresh try, nothing else does").
- What: `_TcpUpstream.__call__` applies `timeout` separately to connect, to the 2-byte length read and to the body
  read, and `drain()` has no timeout at all. `reused` is true for every failure on an already-open connection, so a
  `TimeoutError` (not only a close by Unbound) is also retried on a fresh connection.
- Scenario: client keeps a TCP/DoT connection open, second query hits a slow recursion. Reused connection: 5 s wait,
  then close, reconnect, resend, another up to 5 s per stage.
- Consequence: the client waits 10 s or more (worst case about 4x the timeout) instead of the documented 5 s; Unbound
  receives the same query twice; the comment's "nothing else does" is false.

### C3. Non-QUERY opcodes: silence from Unbound is a drop, not a SERVFAIL
- Reach: `supported`. Confidence: `sure`.
- Where: `dns_proxy/pfb_dns_proxy.py:337-338` against docstring `:15` and `:27` ("silence is a SERVFAIL, as in the
  module mode").
- What: for opcode != 0 the proxy returns `await forward(wire)` directly; `None` (timeout, no descriptor) means no
  reply at all, in both modes.
- Scenario: NOTIFY/UPDATE/STATUS query while Unbound is down or slow.
- Consequence: the client gets nothing and retries until its own timeout, and nothing is logged (the
  "no reply from Unbound" warning is also skipped).

### C4. `--no-module` does not "forward every query"
- Reach: `latent` (flag unused, see C1). Confidence: `sure`.
- Where: `dns_proxy/pfb_dns_proxy.py:687` (help "forward every query"), `:18`, issue table ("forwards every query to
  Unbound"); code `:334-344`.
- What: before the `module is None` branch the proxy drops QR packets, answers FORMERR itself for `qdcount != 1` or
  more than 8 other records, and answers FORMERR for anything `dnswire.parse` rejects.
- Scenario: a query Unbound would answer but the proxy's parser or the 8-record limit rejects.
- Consequence: the proxy makes its own decisions in the mode documented as having none; the long docstring (`:26`) is
  accurate, the short help and the issue are not.

### C5. "A DoT configuration error keeps the plain listeners up" does not hold for temp-file failures
- Reach: `supported` (full or read-only temp dir, unwritable `TMPDIR`). Confidence: `likely`.
- Where: `dns_proxy/pfsense_dot.py:102-109` (outside the `try` at `:110`), `dns_proxy/pfb_dns_proxy.py:699-704`
  (`_dot_setup` catches only `DotConfigError`), `main` `:765-771` (catches only `DropError`, `ListenError`).
- What: `tempfile.TemporaryDirectory`, `os.open` and the PEM write raise plain `OSError`, which nothing converts.
- Scenario: `/tmp` full or not writable when the proxy starts with `--dot`.
- Consequence: traceback, exit, `daemon -R 5` relaunch loop with LAN DNS down: exactly what the docstring (`:44-46`)
  and the PR body ("A DoT configuration error keeps the plain listeners up") say cannot happen.

### C6. "The proxy exits only when no plain address binds" is not a true universal
- Reach: `supported`. Confidence: `sure`.
- Where: PR body "Shipped proxy"; docstring `dns_proxy/pfb_dns_proxy.py:38-39` ("It exits 1 only when no address binds
  UDP+TCP"); code `:723,735-736,765-771`.
- What: the proxy also exits on an unknown user or refused drop (documented elsewhere), on any module boot failure
  (`boot()` raising, `init_standard()` false: uncaught, traceback), on C5, and on a non-`OSError` from `bind()` (for
  example `--port 70000` gives `OverflowError`, which `bind()` re-raises).
- Scenario: `/var/unbound/pfb_unbound.py` missing or failing to import at start.
- Consequence: relaunch loop every 5 s with every client-facing address down, while the text promises exit only for
  the no-address case.

### C7. Supplementary groups are cleared, not "set to NAME's"; root-to-root does not "change nothing"
- Reach: `supported`. Confidence: `sure`.
- Where: `dns_proxy/pfb_dns_proxy.py:21-22` ("supplementary groups, group and user are set to NAME's"), `:150-151`
  ("Becoming the user the process already is (root to root) works and changes nothing"), code `:153`
  (`os.setgroups([])`).
- What: the code never calls `os.initgroups`/`getgrouplist`; the supplementary set becomes empty.
  `tests/dns_proxy/test_privilege_drop.py:249` asserts `"Groups": []`, i.e. the test pins the code, not the claim.
- Scenario: the `unbound` account is given a supplementary group that grants access to a log, list or socket.
- Consequence: Unbound hosting the module has that access; the proxy hosting the same module does not, and file
  access fails only in proxy mode.

### C8. Observer socket: "only its owner (the user Unbound runs as) can report" depends on `--user`
- Reach: `latent` (rc passes `--user unbound`; default is no drop). Confidence: `likely`.
- Where: `dns_proxy/pfb_dns_proxy.py:434-435,447-448`; default `:19` ("default: keep it");
  `dns_proxy/pfb_upstream_observer.py:93-94`.
- What: the socket's owner is whoever the proxy runs as. Without `--user` that is root, mode 0600, and Unbound
  (user `unbound`) gets `EACCES` on every `sendto`, which the observer swallows silently (`except OSError: pass`).
  Separately, `bind()` then `chmod()` leaves a window at the umask's mode (pre-walk item 2).
- Scenario: proxy started without `--user`, or with a different user than Unbound's.
- Consequence: upstream-block logging is off with no log line on either side.

### C9. "A pointer must point strictly backwards, so a loop is impossible by construction" is false
- Reach: `hostile`. Confidence: `sure` (by reading; bounded).
- Where: `dns_proxy/dnswire.py:201-202`; test comment `tests/dns_proxy/test_dnswire.py:178` ("a cycle needs one
  non-backward hop").
- What: a pointer to an earlier label that runs forward into the same pointer is a loop made only of backward hops
  (`01 61 C0 0C` at offset 12). The loop ends because `wire_len` passes 255 or hops pass 127, not by construction.
- Consequence: none observed beyond a bounded parse and a `WireError`; the stated safety argument is wrong, so a
  later change that relaxes the length or hop bound would rely on a property that does not exist.

### C10. Test name says the block answer "clears RD"; the code copies RD and no test checks RD=1
- Reach: `default`. Confidence: `sure`.
- Where: `tests/dns_proxy/test_frontend_e2e.py:95-98`; code `dns_proxy/pfb_dns_proxy.py:258`.
- What: the test sends `rd=False` and asserts RD is 0. That is "RD copied", which `_answer` does; with RD=1 the
  reply has RD=1. The name states a different behaviour, and the copy is only pinned in one direction.
- Consequence: a regression that always clears (or always sets) RD on block answers passes this test in one of the
  two directions.

### C11. Real privilege-drop tests skip when not root
- Reach: `default` (CI and ordinary developer runs). Confidence: `likely`.
- Where: `tests/dns_proxy/test_privilege_drop.py:34-36`, `:206`, `:254`.
- What: the two tests that start the real process and check uid, gid, groups and file ownership carry
  `skipif(os.geteuid() != 0)`. The suite's own convention elsewhere is "must fail, not skip"
  (`dot_helpers.py:3`, `test_integration_unbound.py:3`).
- Consequence: where tests run unprivileged, "binds, then drops root to `unbound`, then boots the module" and "every
  file it creates belongs to NAME" are covered only by the monkeypatched order test; the PR body's evidence does not
  say which run executed them.
- Settles it: whether the gate run (`run-gates.sh`) executes as root.

### C12. Bind failure message can name the wrong reason
- Reach: `latent`. Confidence: `suspicion`.
- Where: `dns_proxy/pfb_dns_proxy.py:224-225` ("the message names the address and says why", `:201`).
- What: `socket.gaierror` carries an `EAI_*` code in `errno`, and `os.strerror()` reads it as an errno. On FreeBSD
  `EAI_NONAME` is 8, which prints "Exec format error"; on Linux it is negative ("Unknown error -2").
- Scenario: a `--listen` value that is not a usable address (scope id of a missing interface, a host name).
- Consequence: the one log line an operator gets states a false cause.
- Settles it: `bind("fe80::1%nope", 0, udp=True)` on FreeBSD.

### C13. "One log line per burst" is one line until the proxy is completely idle
- Reach: `default` under load. Confidence: `sure`.
- Where: `dns_proxy/pfb_dns_proxy.py:48-49`, reset at `:553-554` (TCP) and `:587-588` (UDP).
- What: the latch re-arms only when the client set, or the in-flight count, reaches zero.
- Scenario: a busy box that never has zero TCP clients or zero UDP queries in flight.
- Consequence: after the first overload, later overloads are never logged, possibly for the life of the process.

### C14. "UDP datagrams wait in the socket ... so none is lost while the module boots"
- Reach: `default` on large lists. Confidence: `suspicion`.
- Where: `dns_proxy/pfb_dns_proxy.py:207-208`.
- What: datagrams wait only up to the socket receive buffer; the boot loads every DNSBL list first, and TCP has a
  backlog of 100.
- Consequence: queries beyond the buffer during a long boot are dropped silently; "none" is not true.

### C15. Reply-log kind differs from Unbound-hosted mode and the PR body does not disclose it
- Reach: `default`. Confidence: `suspicion` (did not read `get_details_reply`).
- Where: `dns_proxy/unbound_shim.py:7-8` ("the cache and local callbacks, which fire only inside Unbound"),
  `dns_proxy/pfb_dns_proxy.py:411-413`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3835-3875`.
- What: inside Unbound the module logs replies as `reply-x`, `cache` or `local`. In the proxy every relayed reply
  fires only the `reply` callback, including answers Unbound served from its cache or local data.
- Consequence: `dns_reply.log` rows, and whatever counts them, no longer distinguish cached and local answers. The
  PR body's "Known limits" lists nothing about reply logging.
- Settles it: read `get_details_reply` for what the kind feeds.

### C16. `MAX_REPORT_OPTION_HEX` comment: "more than an upstream UDP reply holds"
- Reach: `latent`. Confidence: `suspicion`.
- Where: `dns_proxy/pfb_dns_proxy.py:96`, check at `:285`.
- What: upstream replies also arrive over TCP and DoT (forwarding with TLS), up to 64 KiB. An option over 4 KiB
  makes the whole report malformed.
- Consequence: that response's upstream-block signal is dropped, with at most one warning ever
  (`_malformed_reported`).

### C17. "Sends each RAW upstream response" / "relays each raw upstream response"
- Reach: `default`. Confidence: `sure` that it is not the raw response; consequence currently none.
- Where: `dns_proxy/pfb_upstream_observer.py:7,14-16,84-90`; `dns_proxy/pfb_dns_proxy.py:32,291`; PR body "Upstream
  block detection".
- What: the report carries client, qname, qtype, header flags and EDNS options. The proxy rebuilds a response with
  empty sections (`DnsMsg(qinfo, flags, [], [], [])`). The module's handler today reads only flags, options, name,
  type and client (`pfb_unbound.py:3918-3940`), so results match.
- Consequence: "exactly as inside Unbound" holds only while `inplace_cb_query_response` reads nothing else; a module
  change that inspects the answer section would see an empty one in proxy mode only.

### C18. Stale issue reference in the shipped CLI
- Reach: `default`. Confidence: `sure`.
- Where: `dns_proxy/pfb_dns_proxy.py:1,671` ("issue #3512"), versus the PR ("Fixes #3515").
- Consequence: `--help` and the docstring point at the prototype issue; cosmetic.

## 2. Inventory

Verdict key: holds / fails / assumed / unexamined. Obligations: O1 checked against code, O2 whole range, O3
outside code true, O4 delivered and disclosed, O5 statements agree, O6 verification reproducible.

### PR body

| # | Statement | Verdict | Reason |
|---|---|---|---|
| B1 | Proxy "uses the standard library only" | holds | imports of all 6 files read: stdlib only |
| B2 | "launched through `pfb_python.sh`" | holds | `pfblockerng.inc:4061` |
| B3 | "runs the shipped `pfb_unbound.py` unchanged" + reload/control/query channels | assumed | shim imports the file from `--module-dir` unchanged (`unbound_shim.py:451-456`); watchers start in `init_standard` (`pfb_unbound.py:2249-2281`), not traced further; byte-identity to base not checkable (no history) |
| B4 | TCP+DoT capped, cap before handshake, handshake timeout | holds | `pfb_dns_proxy.py:523-536` |
| B5 | Passphrase key refused, no prompt | holds / assumed | callback raises (`pfsense_dot.py:90-111`); propagation through `load_cert_chain` rests on CPython behaviour and on `test_dot.py:300` |
| B6 | Binds, drops to `unbound`, boots | holds | `pfb_dns_proxy.py:729-736`, rc passes `--user unbound` |
| B7 | Unbindable address skipped; exits only when no plain address binds | fails | C6 |
| B8 | DoT config error keeps plain listeners up | fails at an edge | C5 |
| B9 | Listens at Resolver port on saved interfaces plus loopback, saved DoT cert and port | holds | `pfblockerng.inc:4034-4043`; cert and port are read live from config.xml, which the move does not change |
| B10 | Observer relays "each raw upstream response" over a 0600 socket; proxy fires the module's handler; attributed to real client | partly | C17, C8; real client inside Unbound under PROXYv2 is `assumed` (pythonmod `query_reply.addr`, not looked up) |
| B11 | Observer loaded only in proxy mode with forwarding | holds | `pfblockerng.inc:9875,12290-12291` |
| B12 | Evidence: gates PASS at `7d2b3b7fa`; red→green proofs; 7-model review; smoke 16 passed; ui_render 2 passed; redirect probe | unexamined | not reproducible from the snapshot (no history, RUN_IDs external; redirect probe "not committed"). Gates commit `7d2b3b7fa` is not the reviewed head `8ce115ea7`: O6 open |
| B13 | Known limits list | partly | C15 not listed; C1 not listed |
| B14 | Setting, gating, Resolver move, service, redirect, predicates (PHP) | unexamined | out of scope; read only for B2, B6, B9, B11 |

### Issue #3515 (spec)

| # | Statement | Verdict | Reason |
|---|---|---|---|
| I1 | Cap TCP/DoT, `ssl_handshake_timeout` | holds | B4 |
| I2 | `password=` to `load_cert_chain` | holds | `pfsense_dot.py:111` |
| I3 | Tests: temp-key cleanup on failed load, DO bit on chase, UDP reply-ID check | holds | `test_dot.py:183`, `test_safesearch.py:173`, `test_hostile.py:374,387` (names and presence; bodies of the latter two not read) |
| I4 | Modes table, own tab, independent toggle | fails | C1 |
| I5 | "sets `unbound/port` to 5353" | differs, disclosed | PR body keeps the Listen Port and uses `port: 5354` in custom options |
| I6 | `pfb_unbound.py` byte-identical | unexamined | no base to compare |

### `pfb_dns_proxy.py` docstrings and comments

| Lines | Statement | Verdict | Reason |
|---|---|---|---|
| 1, 671 | issue #3512 | fails | C18 |
| 9-19 | option defaults | holds | `parse_args` `:672-687` |
| 15 | `--timeout` before SERVFAIL | fails | C2, C3 |
| 21-23 | `--user` order, groups, ownership, unknown NAME | partly | order holds `:723-736`; groups C7; `''` handled `:723` |
| 25-28 | `--no-module` | partly | C4, C3; no chdir, no observer `:736,745` holds |
| 30-35 | upstream blocks | partly | C17, C8; "one error line" holds `:746-749` |
| 37-39 | per-address bind, exit rule | partly | C6 |
| 41-46 | `--dot` | partly | C5; tlsport 853 fallback holds `pfsense_dot.py:84-87` |
| 48-50 | limits | partly | values hold `:89-91`; "per burst" C13 |
| 52 | stdlib, Python 3.11+ | holds | `start_tls` and builtin `TimeoutError` need 3.11 |
| 85 | Unbound `tcp-idle-timeout` default 30 s | holds | from memory (30000 ms) |
| 91 | asyncio default 60 s | holds | from memory |
| 96 | 4 KiB "more than a UDP reply holds" | fails at an edge | C16 |
| 97 | `4 * 255` bound | holds | 1020 <= 1024 |
| 150-151 | drop order, root to root | partly | C7 |
| 171-172 | `proxy_endpoints` | holds | `:173-176` |
| 201, 224 | ListenError message | fails at an edge | C12 |
| 207-208 | no datagram lost | fails at an edge | C14 |
| 251 | `_error` as Unbound's `error_encode`, "question echoed" | holds, from memory | FORMERR path is header-only by design (`:340`) |
| 328-333 | header checked first, FORMERR header-only | holds | `:334-344` |
| 366-367 | error rcode handling | assumed | Unbound iterator behaviour not looked up |
| 385-391 | chase emulation | holds | matches `pfb_unbound.py:7312-7383` |
| 422-423 | malformed report: first warned | holds | `:426-430` |
| 434-436 | observer socket | partly | C8 |
| 506-507, 518-521 | turn away, DoT in handler | holds | `:523-536` |
| 657 | one fresh try, nothing else | fails | C2 |
| 713-721 | `serve` | partly | C5, C6 |

### Other files

| Where | Statement | Verdict | Reason |
|---|---|---|---|
| `dnswire.py:1-5` | names, canonical rdata, owner-only compression | holds | `_expand_rdata`, `encode` |
| `dnswire.py:59-60` | RFC 1035 types only | holds | layout table |
| `dnswire.py:77` | at most 127 labels | holds | 127 x 2 + 1 = 255 |
| `dnswire.py:201-202` | loop impossible | fails | C9 |
| `dnswire.py:265` | trailing bytes ignored | holds | `parse` |
| `proxyv2.py:1,13` | v2 header | holds | layout read |
| `pfsense_dot.py:1-6` | settings read, chain order | holds / assumed | pfSense `unbound.inc` not looked up |
| `pfsense_dot.py:51` | missing CA or loop ends chain | holds | `:55`; a CA with bad base64 raises instead |
| `pfsense_dot.py:98-99` | private files gone before return | holds | `TemporaryDirectory` context; creation failure is C5 |
| `unbound_shim.py:1-11` | mirrors pythonmod; not modelled list | assumed | Unbound sources not looked up; C15 |
| `unbound_shim.py:249-250` | createResponse: EDNS removed, CD cleared | holds in code | `:255-256` |
| `unbound_shim.py:464` | CWD stays | holds | no chdir back |
| `pfb_upstream_observer.py:7-21` | report format, never delays, install path | holds | `:80-99`, `pfblockerng.sh:404-417`; C17 |

### Tests (names and docstrings)

| Where | Verdict | Reason |
|---|---|---|
| `test_frontend_e2e.py:95` | fails | C10 |
| `test_privilege_drop.py` real-process tests | weak | C11 |
| `test_privilege_drop.py:249` | pins code against docstring | C7 |
| `test_dnswire.py:160-186` | hold | bodies read |
| `test_connection_limits.py:245-337` | hold | bodies read; timeouts read at call time, so monkeypatch is effective |
| `conftest.py:22` "symlinked, byte-identical" | holds | `symlink_to(SHIPPED_DIR / name)` |
| `test_listen_errors.py:175-196`, `test_dot.py:300` | hold | bodies read (partly) |
| all other tests (about 150) | unexamined | names listed, bodies not read |

## 3. Outside my lens

- No TC/size handling for answers the proxy encodes itself over UDP (block answers, chased SafeSearch answers).
- `Frontend.stop()` unlinks the observer socket by relative path; a successor's socket could be removed if two
  instances ever overlap.
- UDP IPv6 socket does not set `IPV6_V6ONLY` while the TCP one does (`bind()`), relevant only for wildcards.

## Not checked

- Nothing was run.
- Unbound and pfSense sources were not consulted; rows marked `assumed` or "from memory" rest on that.
- PHP, rc and UI claims of the PR body beyond the four rows noted.
- Bodies of most tests; `test_integration_unbound.py`, `test_unbound_clause_shape.py`, `test_upstream_observer.py`,
  `test_safesearch.py`, `test_hostile.py`, `test_no_module.py` were checked by name only.
- Byte-identity of `pfb_unbound.py` and every "Evidence" claim (no history in the snapshot).
