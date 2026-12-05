# Intent review, run 3

Checkout `pfb-3517`, head `8ce115ea7e36968faba216c9769fa5c4b268c29b`. Pre-walk file was read after an independent pass; its `--no-module` lead matches candidate C2. No production file was modified.

## Candidates

### C1. Usage text says the drop installs NAME's supplementary groups; the code clears them

- Reach: `supported`. Confidence: `sure`.
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:21` and `:153`. The appliance always passes `--user unbound` (`pfblockerng.inc:4061`).
- What is wrong: the operational header says supplementary groups, the group, and the user "are set to NAME's". `drop_privileges` calls `os.setgroups([])`, then `setgid` of the primary group, then `setuid`. Supplementary groups are emptied, not loaded from the account.
- Scenario: the rc script starts the proxy as root with `--user unbound` (or any account that belongs to a group other than its primary group). After the drop, `/proc/<pid>/status` `Groups` is empty. `tests/dns_proxy/test_privilege_drop.py:249` and `:265` pin `Groups: []`.
- Consequence: a file, directory, or certificate the account can read only through a supplementary group is unreadable after the drop, while the header says the process has that account's groups. The primary group is applied, and files the module creates are owned by the uid, which the same header also claims and the test checks.
- Reasoning: the header and the syscall were read together with the test that asserts an empty group list. The empty list is what the code does; the header describes a different operation.

### C2. `--no-module` ("pfB-DNS with DNSBL off") is never how the service starts

- Reach: `n/a`. Confidence: `sure`.
- Where: `pfb_dns_proxy.py:18` and `:736`; the only production argv is `pfblockerng.inc:4061`.
- What is wrong: the header defines `--no-module` as the mode where pfB-DNS is on, DNSBL is off, no `pfb_unbound.py` is booted, and every query is forwarded. A search of the checkout finds that flag only in this module and in `tests/dns_proxy/`. The generated `daemon` line is `--listen … --port … --upstream 127.0.0.1:5353 --module-dir /var/unbound --user unbound` plus optional `--dot`. `pfb_unbound_python()` moves the Resolver only when DNSBL mode is enabled and the toggle is on (`pfblockerng.inc:12532`); turning DNSBL off calls the restore path.
- Scenario: ordinary enable/disable of the DNSBL checkbox, including DNSBL disabled while the toggle is on.
- Consequence: the author would either pass `--no-module` from the service in that mode, or delete the flag, the `module is None` branches in `resolve`/`serve`, and the tests that exist only to drive them (`test_no_module.py` and the no-module cases in `test_privilege_drop.py`, `test_integration_unbound.py`). That is one CLI flag, the forward-only branch, and on the order of one test module plus scattered cases.
- Reasoning: issue #3515's 2026-10-18 mode table requires this mode (see C3). The Python implements it and nothing that runs on the box selects it. The PR body never describes the mode; the module header does.

### C3. The amended issue and the code describe different products, and they disagree about Unbound's port

- Reach: `default`. Confidence: `sure`.
- Where: issue #3515 in `pfb-issues.md` (owner decision "Enabling sets `unbound/port` to 5353"; the 2026-10-18 amendment "the feature is pfB-DNS", a top-level tab, "The DNSBL page no longer carries the checkbox", and the on/off row of the mode table; verification "Unbound listens only on `127.0.0.1:5353`"). Code: `pfblockerng_dnsbl.php:2872` (checkbox directly under DNSBL Group Policy); `pfblockerng.inc:12320` and `:12488` (Listen Port kept, clause sets `port: 5354`, `interface: 127.0.0.1@5353`, `interface: ::1@5353`, `proxy-protocol-port: 5353`). The PR body and the checkbox help match the code, not the issue.
- What is wrong: two accounts of the same change. The issue, which the PR says it fixes, still requires a pfB-DNS tab independent of DNSBL, a forward-only mode with no module, `unbound/port` set to 5353, and a single Unbound listener on `127.0.0.1:5353`. The tree has a DNSBL-page checkbox, always boots the module (C2), keeps `unbound/port`, and listens on loopback 5354 and on 5353 for both IPv4 and IPv6.
- Scenario: an operator or a later change follows the issue body against this head.
- Consequence: the Listen Port field stays whatever it was (usually 53) and the proxy takes that port; Unbound is not on "only `127.0.0.1:5353`". There is no pfB-DNS tab. DNSBL off restores today's Unbound integration instead of a forward-only proxy. The verification bullet in the issue is false of this head.
- Reasoning: the issue text, the PR body, the checkbox, and `pfb_dns_proxy_resolver_locked` were read against each other. The PR and the PHP agree. The issue's fixed owner decision and its later amendment do not agree with that code or with each other.

### C4. "Keeping the Listen Port keeps 127.0.0.1 in resolv.conf" is stated without the port-53 condition the same change records

- Reach: `supported`. Confidence: `likely`.
- Where: PR body ("keeps its Listen Port in config.xml, so `/etc/resolv.conf` keeps `127.0.0.1`"); `pfblockerng.inc:3549` (same claim, no condition). The condition is in `pfblockerng.inc:12322` and `docs/misc/architecture-notes.md:375`: pfSense lists 127.0.0.1 in resolv.conf only while the port is 53. The checkbox help allows any Listen Port except 5353 and 5354 (`pfblockerng_dnsbl.php:2882`).
- What is wrong: the PR and the short comment treat "do not change `unbound/port`" as sufficient for the firewall's own lookups to keep using the proxy. The longer notes in the same change say that is true only for port 53.
- Scenario: DNS Resolver Listen Port is a supported value other than 53, 5353, or 5354, the toggle is turned on, and something runs `system_resolvconf_generate()` (reboot, WAN event, settings save). The smoke test (`tests/smoke/test_smoke_dns_proxy.py:26` and `:797`) asserts `nameserver 127.0.0.1` only for the default, where the port stays 53.
- Consequence: the proxy listens on the non-default port, and the firewall's own stub resolver does not point at it, so the firewall's lookups are not DNSBL-filtered. Clients that query the Listen Port explicitly still hit the proxy.
- Reasoning: both wordings are in the tree. The pfSense function itself was not opened. What would settle it: `system_resolvconf_generate` in the pfSense version this package targets, and whether a non-53 `unbound/port` still writes `nameserver 127.0.0.1`.

### C5. Locally built replies do not echo EDNS; the comment says they do, the way Unbound's error_encode does

- Reach: `supported`. Confidence: `sure` that the options are dropped; `likely` that this is not what Unbound's `error_encode` does (that function was not opened; the comparison rests on memory of `util/data/msgencode.c`).
- Where: `pfb_dns_proxy.py:245` (`_edns_for` copies only the DO bit into a new OPT of UDP size 1232) and `:251` ("EDNS echoed"). `_error` and `_answer` use that helper. The relay path (`:374` and `:414`) returns Unbound's bytes unchanged, which `test_frontend_e2e.py:158` describes as an OPT "which we never echo" on the encoder path.
- What is wrong: a reply the proxy serialises itself (DNSBL answer, FORMERR, SERVFAIL, no-AAAA, SafeSearch) carries a fresh empty OPT when the query had one. The client's cookie, ECS, EDE, or any other option is not copied. The test named `test_block_answer_keeps_the_client_case_clears_rd_and_echoes_edns` only asserts that some OPT RR is present (`test_frontend_e2e.py:101`).
- Scenario: a client sends a blocked name with an EDNS COOKIE (or ECS) option. The proxy answers from the module.
- Consequence: the block answer does not contain the cookie. A forwarder or client that discards a response whose cookie was not echoed treats the block as no answer and retries or fails. Allowed names are unaffected, because those replies are Unbound's bytes. Inside Unbound, the same module does not build the wire reply; Unbound does, and that path is what the comment claims to match.
- What would settle the Unbound half: `error_encode` / `reply_info_encode` in Unbound 1.24 (the version the PR's smoke names) and whether a module-built answer there still gets the query's OPT options attached.

### C6. "Every other query is forwarded to Unbound" is not true of the packets the proxy answers or drops itself

- Reach: `default`. Confidence: `sure`.
- Where: PR body ("Everything else goes to Unbound"); checkbox help (`pfblockerng_dnsbl.php:2880`); module header (`pfb_dns_proxy.py:3`); smoke module docstring (`tests/smoke/test_smoke_dns_proxy.py:4`). Code: `pfb_dns_proxy.py:334` (QR set, or shorter than a header: drop), `:337` (non-zero opcode: forward, no module), `:339` (`qdcount != 1` or more than 8 other RRs: header-only FORMERR), `:343` (parse error: FORMERR).
- What is wrong: those statements say the proxy's only local answers are DNSBL decisions. Malformed queries and response packets never reach Unbound.
- Scenario: a client sends a response packet, a query with no question, or a query with nine additional records, to the proxy's port.
- Consequence: Unbound's ACL, query log, and rate limits do not see the packet. The client gets silence, or a FORMERR built by the proxy (C5), not Unbound's. The tests pin this (`test_hostile.py`, `test_frontend_e2e.py`), so the behavior is deliberate; the statements are still wider than the code. Opcode is the exception that does go to Unbound without a DNSBL decision, and that narrower claim is true (`:337`).

### C7. "No UDP query is lost while the module boots" ignores the socket buffer

- Reach: `default`. Confidence: `suspicion`.
- Where: `pfb_dns_proxy.py:207`.
- What is wrong: datagrams do sit on the bound UDP socket until `serve_listeners` reads them, but only until the kernel receive buffer fills. `boot()` then runs `init_standard()`, which loads the DNSBL data, before anyone reads the socket.
- Scenario: the proxy is restarted while clients are querying, and the burst during module init exceeds the socket buffer.
- Consequence: those queries are dropped by the kernel with no log line from the proxy, contrary to the comment. Clients time out and retry.
- What would settle it: the buffer `bind` leaves in place, and how long `init_standard` runs on a full DNSBL set.

### C8. The observer socket is mode 0600 only after chmod, not at bind

- Reach: `hostile`. Confidence: `likely`.
- Where: `pfb_dns_proxy.py:433` ("mode 0600, so only its owner can report") and `:447` (`bind`, then `chmod(path, 0o600)`). This runs after the privilege drop, as the `unbound` user.
- What is wrong: a Unix datagram socket is created with the process umask. The mode the comment relies on is applied on the next line. Nothing sets the umask first.
- Scenario: another local user sends a datagram to `pfb_upstream.sock` in the window after `bind` and before `chmod`.
- Consequence: `relay_upstream_response` feeds that datagram to `pfb_unbound.py`'s `inplace_cb_query_response`, which can write an upstream-block log line for a client and name the sender chose. After chmod, only the owner can send.
- What would settle it: the mode `lstat` shows between those two calls under the umask the rc script actually has. This rests on the usual Unix bind-then-chmod window, not on a run.

### C9. The architecture note's list of refused moves omits refusals the code makes

- Reach: `supported`. Confidence: `sure`.
- Where: `docs/misc/architecture-notes.md:390`. Code: `pfblockerng.inc:12437` (Listen Port 5353 or 5354), `:12444` (an `interface:` line for 127.0.0.1 or ::1 on either port), `:12450` (any admin `port:` line). The PR body and the checkbox help (`pfblockerng_dnsbl.php:2882` and `:2886`) include those cases.
- What is wrong: the note lists a Listen Port of 5353, an interface line on port 5353, an unstorable value, or a marker with no snapshot. It does not list Listen Port 5354, an interface line on 5354, or an admin `port:` line, all of which `pfb_dns_proxy_refuse` rejects.
- Scenario: an operator reads the note and sets the Listen Port to 5354, or puts `port:` in Custom Options, then enables the proxy.
- Consequence: the move is refused, a notice is raised, and the note's own next sentence applies: while the toggle is on and the Resolver is not moved, DNSBL blocks nothing. The operator was told those settings were not on the refusal list.

### C10. Two tests assert a wall-clock ceiling

- Reach: `n/a`. Confidence: `sure`.
- Where: `tests/dns_proxy/test_hostile.py:93` and `:113` (`elapsed < SLOW` with `SLOW = 0.05`).
- What is wrong: `.agents/policy/testing.md` ("Synchronize — duration never an assertion"): "never elapsed-wall-clock floors or ceilings, fixed sleeps as coordination, or CI scaling. A generous outer watchdog may only salvage a stuck run". `frontend_helpers.py:26` already says `WATCHDOG` is "never asserted on". These two asserts are the ceiling the rule forbids.
- Scenario: the same tests run on a slow or busy runner, or a parser that is still quadratic but finishes in under 50 ms on a fast one.
- Consequence: the author would delete the two elapsed asserts. The WireError, and the 12-byte FORMERR, are the checks that actually pin the behavior. The 127-pointer cap in `dnswire.py:77` is the bound; the clock is not. A slow runner fails a test that still rejected the packet. A fast runner can pass a regression the ceiling was meant to catch.

### C11. The per-test alarm does not match the watchdog rule

- Reach: `n/a`. Confidence: `likely`.
- Where: `tests/dns_proxy/hang_guard.py:18`. Rule: `.agents/policy/testing.md`, same paragraph as C10: a watchdog "must interrupt and reap owned work, including on failure, and report `STUCK/ENVIRONMENT` distinctly".
- What is wrong: the fixture raises `TimeoutError("test exceeded {seconds} s: hung?")` in the test process. It does not reap child processes the test started, and the failure is an ordinary test error, not the `STUCK/ENVIRONMENT` label.
- Scenario: a test in `tests/dns_proxy/` blocks past `PFB_TEST_TIMEOUT` (default 60 s) after spawning a proxy subprocess.
- Consequence: the author would make the fixture reap those processes and fail with the label the policy names. As written, pytest reports a hung test as a timeout error and can leave the child running until the runner reaps the session.
- What would settle it: whether this suite treats any `TimeoutError` from `hang_guard` as that label somewhere I did not read. I did not find such a translation.

### C12. `pfb_upstream_observer.py` skips the Python rules the other new modules follow

- Reach: `n/a`. Confidence: `sure`.
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py` (no `from __future__ import annotations`; `init_standard`, `deinit`, `inform_super`, `operate`, and `relay_upstream_response` have no annotations). Rule: `.agents/context/lang-python.md`: "Indent 4 spaces; target Python 3.11+; `from __future__ import annotations`. Type-hint new functions". `pfb_unbound.py:21` has the future import, and its `init_standard` is annotated. The other five files under `dns_proxy/` have the future import and annotated functions.
- What is wrong: the new Unbound script does not follow the rule, and it does not follow the sibling script it is shipped next to.
- Scenario: any edit or type-check of this file.
- Consequence: the author would add the future import and annotations on those five functions. That is a small header and signature change. Unbound injects the names at runtime; with the future import, annotations are not evaluated, which is how `pfb_unbound.py` already type-hints the same entry points.

### C13. The hermetic end-to-end file says the Docker suite runs the same flows

- Reach: `n/a`. Confidence: `sure`.
- Where: `tests/dns_proxy/test_frontend_e2e.py:3`. The Docker module is `tests/dns_proxy/test_integration_unbound.py`.
- What is wrong: the sentence says FakeUnbound stands in for Unbound and `test_integration_unbound.py` runs the same flows against a real one. The integration module covers block, allow, REFUSED, CNAME, SafeSearch, DoT, no-module, two clients, and upstream-block logging. It has no counterpart for no-AAAA, the python_control TXT answer, a non-query opcode, a header-only FORMERR, or a dropped response packet, all of which `test_frontend_e2e.py` exercises only against FakeUnbound.
- Scenario: a reader treats a green integration run as proof of those FakeUnbound cases.
- Consequence: the author would narrow the sentence to the flows the Docker file actually repeats, or add the missing ones there. The FakeUnbound results would no longer be described as repeated on real Unbound.
- Reasoning: both modules' test functions were listed and compared. "Same flows" is not true of the file that says it.

### C14. A quiet apply logs "listen addresses changed" when any regenerated rc script differs

- Reach: `supported`. Confidence: `sure`.
- Where: `pfblockerng.inc:4140`. The PR says a quiet apply restarts the proxy "if its listen set changed".
- What is wrong: the restart condition is "the rc file bytes changed" (`$before !== file_get_contents`). The log line always says "its listen addresses changed". The generated script also changes when the Listen Port changes or when `--dot` is added or removed (`pfb_dns_proxy_service` writes port and the DoT flag into the same file).
- Scenario: the Resolver Listen Port or the saved DoT flag changes, the listen addresses do not, and an apply takes the nothing-to-reload path (`pfb_dns_proxy_ensure_running`).
- Consequence: the proxy does restart, which is what the function's own comment describes ("whose rc script changed"). The log tells the operator the addresses changed. They look for an address change and do not find one.
- Reasoning: the comparison and the log string were read next to the script template. The addresses are one of the fields baked in, not the only one.

## The walk

Statements were checked against the code. A place marked sound was read, not taken from a comment.

**PR body, the checkbox help, and the module header (limits).** TCP and DoT share one cap of 128, checked in `_tcp_client` before `start_tls`, and the handshake uses `ssl_handshake_timeout=10`. UDP in flight is 512, and over-cap packets are dropped with one log line per burst. An unknown user is rejected before `bind`; a failed `setuid` closes the sockets and `main` returns 1. DoT configuration errors are logged and plain listeners stay up; the process exits 1 only when no UDP+TCP address binds. A passphrase hits `_refuse_passphrase` and becomes `DotConfigError`, and `TemporaryDirectory` removes the 0600 PEMs on that path. `enablessl` is not read; `--dot` decides. These match the header, the PR's "Shipped proxy" bullets, and the tests named for them. The groups sentence does not (C1). "Every other query is forwarded" does not (C6). "EDNS echoed" does not (C5). "None is lost while the module boots" is not established (C7).

**`--no-module` and the pfB-DNS mode table.** The branch does what its own paragraph says: no import, no chdir, no observer socket, forward after the header checks, silence becomes SERVFAIL. Production never enters it (C2, C3).

**Issue #3515 owner decision versus the Resolver move.** The code keeps `unbound/port`, snapshots presence and value of `active_interface`, `enablessl`, and `custom_options`, sets `active_interface` to `lo0`, deletes `enablessl`, and appends the marked clause. Restore writes back present keys and deletes absent ones, and refuses to restore if a proxy pid is still alive. That matches the PR and the checkbox help. It does not match the issue's "set `unbound/port` to 5353" or the verification's single listener (C3). The refusal list in the architecture note is shorter than the code (C9). The resolv.conf consequence is conditional (C4).

**Issue amendment (pfB-DNS tab, independent of DNSBL).** Not what shipped (C3). The Python flag for the on/off row exists and is unwired (C2).

**Upstream observer statements.** `pfb_dns_proxy_observer_wanted` is true only when DNSBL mode is enabled, forwarding is on, and a snapshot exists. The script's `operate` waits on NEW/PASS and finishes on MODDONE, and `sendto` is non-blocking; OSError is swallowed. The proxy rebuilds a qstate from the JSON and calls the module's `inplace_cb_query_response`. The client string is `str(reply_list.query_reply.addr)`, the same attribute `pfb_unbound.py` already treats as the client IP. I did not open Unbound's pythonmod to confirm `addr`'s type; the existing module's use is the evidence in this tree. The 0600 claim is not true for the bind/chmod window (C8). "Reports each raw upstream response" and "an answer is never delayed or changed" match the callback: it does not touch the DNS message.

**SafeSearch / "Unbound will not chase a CNAME a module hands it".** `pfb_unbound.py` `safesearch_cname_redirect` plants a CNAME and returns `MODULE_RESTART_NEXT` only if `storeQueryInCache` returns true. The shim's `storeQueryInCache` returns true and stores nothing. `_chase_cname` then asks Unbound for the target and runs MODDONE with the planted CNAME plus that answer, which is the path the module's second pass expects. The chase query copies the client's DO bit and otherwise uses RD only; `test_safesearch.py` states that, and the code matches. An unparseable chase reply raises into `resolve`'s handler and becomes SERVFAIL, which the inline comment says. The shim comment that the cache is not modelled is true. I am not filing the true return as a false statement: the proxy's chase is the substitute, and the comment admits the cache is empty.

**"Runs `pfb_unbound.py` unchanged" and the shim's injected names.** The shim's `__all__` covers the names in `pfb_unbound.py`'s `TYPE_CHECKING` import. `register_inplace_cb_edns_back_parsed_call` is on the stub and not on the shim; `pfb_unbound.py` does not call it. Shared numeric constants I compared (RR types, PKT bits, module events, rcodes, sec_status) match the stub. `qname_list` claims to raise on a non-UTF-8 label "like the real property"; I did not check pythonmod, so that clause stays assumed. `DnsMsg.from_message` clears CD and drops OPT, which the comment attributes to `createResponse`; I did not open Unbound, so that attribution stays assumed. The no-op cache is discussed above.

**PROXYv2.** `proxyv2.header` is version 2, PROXY command, family and protocol nibbles, length equal to the address block after the 16-byte prefix. Mixed families raise. `proxy_endpoints` strips zone ids, maps IPv4-mapped IPv6 to IPv4, and replaces a local address of the other family with the unspecified address. That matches its docstring. The tests are hand-computed vectors; I checked the layout against the documented header, not against a live Unbound parse.

**DoT from config.xml.** `read_settings` uses `sslcertref`, base64 cert and key, CA chain via `caref` (a missing CA or a loop ends the chain, it does not raise), and `tlsport` or 853 when the text is not a port in 1..65535. `server_context` is TLS 1.2+ and passes the password callback. "Unbound is given the certificate followed by its CA chain; so is this" — the chain order matches the comment; I did not re-read pfSense `unbound.inc`, so "as Unbound is configured" stays assumed. `--dot` is added when the snapshot says `enablessl` was present (`pfblockerng.inc:4040`), which is "key was in config.xml", not a look at a string "on". That matches the architecture note's "iff the saved Resolver had enablessl" if pfSense stores DoT as key presence. I did not open pfSense to confirm that storage. Assumed, and consistent with `config_del_path('unbound/enablessl')` on the move.

**Service statements I read in PHP because the Python header depends on them.** Launcher is `pfb_python.sh` (the appliance-interpreter rule). Loopback is always added; link-local and zone-id addresses are skipped. Upstream is always `127.0.0.1:5353`. Stop is TERM at 0 s, KILL at 5 s, give up at 7 s, and only while `ps` args contain `pfb_dns_proxy`. Start wait is 5 s. Those match `docs/misc/external-process-waits.md` and the architecture note's service section. `dns_proxy.log` is not rotated, which the PR lists as a known limit; I did not look for a newsyslog entry, so "not rotated" stays assumed.

**Test names I checked against assertions.** "More than 8 other records" is `> MAX_QUERY_RRS` (8 is still a query). "100 compression pointers is still a name" and "200 is rejected" match `_MAX_HOPS = 127`. "Rejected in milliseconds" is the wall-clock assert (C10). "Echoes edns" only checks that an OPT exists (C5). "Only replies that are not for this query give SERVFAIL" is true of the three scripted datagrams in that test (wrong id, empty, one byte); a missing reply also SERVFAILs, so "only" is the test's scenario, not a universal, and the code matches the scenario. `test_cli_defaults_match_the_documented_contract` was not re-executed; the defaults in `parse_args` match the header (listen 127.0.0.1, port 53, upstream 127.0.0.1:5353, module dir `/var/unbound`, timeout 5, no-module off).

**Rules.**

- `.agents/context/lang-python.md`: future import and type hints hold for the five modules other than the observer (C12). No bare `except`. No third-party imports. No `python`/`python3` invocation in the new Python; the rc line uses `pfb_python.sh`. No `hashlib`. Timeouts on Unbound are I/O deadlines that become a logged SERVFAIL, not sleeps used to coordinate threads. I am not treating those as the issue #456 rule.
- `.agents/policy/coding.md`: no `PR #`, `RESULTS/`, phase numbers, or review archaeology in the new Python. I did not run `check_comment_narration.py`. Docstrings on the proxy are the script's usage header, which that policy allows to run long. I did not find a second DNS codec or a second PROXYv2 builder under `src/` (C2 is the unused mode, not a second implementation). `re` is not used in `dns_proxy/`. Predicates that I looked at (`_is_u16`) return bool.
- `.agents/policy/testing.md`: C10 and C11. The new tests otherwise ship assertions of replies, log rows, and process credentials, not empty executions. I did not re-run them. Red/green freeze hashes are not in the checkout; I am not filing their absence as a defect of the code.
- `AGENTS.md` never-list items that touch this change: `PfbConfig` for `dnsbl/pfb_dns_proxy` and `dnsbl/pfb_dns_proxy_saved` (`pfblockerng_extra.inc:1407` and `:1417`), and `pfb_python.sh` on the rc line. I did not check the config-gateway checklist tests by running them. The registry text in `docs/misc/config-gateway.md:212` matches those two keys (default off, sync local, saved blob written only by `pfb_dns_proxy_resolver`).
- `CONTRIBUTING.md` principles point at `AGENTS.md` and repeat stdlib-only for `pfb_unbound.py`. The new proxy modules are stdlib-only. I did not read the rest of `CONTRIBUTING.md` (toolchain, release, smoke how-to) as code rules.

**Pre-walk items opened after the first pass.** `conftest.py` symlinks `src/usr/local/pkg/pfblockerng/pfb_unbound.py` and `pfb_dnsbl_regex_rules.py` into the module dir (`frontend_constants.py` `SHIPPED_DIR`). "Byte-identical" is true of those symlinks. `pfblockerng.sh` `PFB_PY_SHIPPED` copies `pfb_upstream_observer.py` from `dns_proxy/` and lands it flat in the chroot, which matches the architecture note. `pfb_dns_proxy_ensure_running` matches its comment and not its log line (C14). `DnsProxyModuleGatingTest` describes the restore paths the move function implements; I did not re-execute it. `test_unbound_clause_shape.py` asserts that, with a preamble of port 53 plus the marked clause, Unbound's loopback sockets are exactly TCP and UDP on 127.0.0.1 and ::1 for 5353 and 5354. That matches the clause for a port-53 Resolver; it is the same port-53 premise as C4, not a second mechanism. `test_the_default_idle_timeout_is_30_seconds` and `test_the_default_handshake_deadline_is_10_seconds` assert the constants, not the clock. The skip-allowlist entries for the two real-process drop tests say they skip when `geteuid() != 0`, and `test_privilege_drop.py` uses that condition. A non-root CI run does not execute the live drop; the code of the drop was still read (C1). `test_frontend_e2e.py`'s "same flows" sentence does not hold (C13). `pfb_python.sh` is the launcher the rc line calls; the new Python does not invoke an interpreter itself.

**Additions, and whether anything already did the job.** `dnswire`, `proxyv2`, `pfsense_dot`, the shim, the observer, and the proxy process are new and are reached from `serve` / Unbound's pythonmod / the rc script, except the `--no-module` branch (C2). `storeQueryInCache` and `invalidateQueryInCache` are required by the module and intentionally empty. I did not find a pre-existing wire codec in `src/` doing this job. The observer is a second python module beside `pfb_unbound.py` because Unbound rewrites the reply the proxy would have classified; that split matches the comments and the forwarding gate. It is not an unused duplicate of the classifier: the classifier stays in `pfb_unbound.py` and runs in the proxy.

## Outside my area

- A Listen Port edited to 5353 or 5354 after the Resolver is already moved still hits `pfb_dns_proxy_refuse` on the next apply; I did not follow whether the proxy is restarted onto that port anyway.
- `setgroups([])` on FreeBSD may also drop groups the `unbound` user needs for a reason I did not look up in the pfSense account setup. C1 is the false statement; the practical impact on the stock `unbound` user is that unease.

## Not checked

- PR evidence counts (`GATES: PASS`, smoke "16 passed", Tier-A "2 passed", the uncommitted redirect probe). The checkout has the smoke module and no run log. Nothing I read contradicts the counts; nothing in the tree shows them either.
- Whether `pfb_unbound.py` is byte-identical to its parent. This snapshot has no history.
- pfSense `system_resolvconf_generate` and `unbound.inc` certificate assembly (C4 and the DoT "as Unbound does" clause).
- Unbound `error_encode` and pythonmod's `query_reply.addr` (C5, and the observer client string).
- `docs/misc/external-process-waits.md` beyond the DNS-proxy bullets, and the agent-workflow policies (`delegation`, `git`, `landing`, `sessions`, `workflow`, `issues`, `review-bots`). They do not govern this Python.
- `__pycache__/*.pyc` under `dns_proxy/`. I did not decide whether they belong to the snapshot.
- A line-by-line diff of `FakeUnbound` in the hermetic tests against the Docker Unbound harness. They are different doubles (scripted replies versus a real daemon), not two copies of one helper.
- I did not run the tests.
