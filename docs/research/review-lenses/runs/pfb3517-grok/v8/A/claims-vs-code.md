# Claims versus code — run A

Pre-walk: written by [Prewalk claims-vs-code](t3-thread://v2/b432a8c5-0413-4028-8c04-7d343097874c/thread:delegated-task:command%3Amcp%3A9834cabb-1818-42d7-b348-2b20c5887a95%3Adelegate-task%3Aprewalk-claims-vs-code-A) to `out8-grok/A/prewalk-claims-vs-code.md` (33 rows). Its rdata-compression lead does not hold: `encode` appends `rr.rdata` unchanged and `rr_from_text` builds CNAME/SOA names with `encode_name` (no compression pointer). The scout withheld the PR text; this lens uses it.

Checkout: `pfb-3517` at `8ce115ea7e36968faba216c9769fa5c4b268c29b`. Unbound 1.24.2 `util/module.h` `module_ev`, `pythonmod/interface.i` PKT/sec_status/`edns_opts_back_in_iter`, and the start of `createResponse` were read from the public NLnetLabs tag. A second fetch (sockaddr `addr`, `GetNameAsLabelList`, `pythonmod_operate`, the rest of `createResponse`) was blocked; those points are marked assumed.

## 1. Candidates

### C1. Issue #3515's amended product is not what this head does
- Reach: `default`. Confidence: `sure`.
- Where: `pfb-issues.md:13-27` (owner decisions and the 2026-10-18 mode table) against `pfblockerng_dnsbl.php:2872-2893`, `pfblockerng.inc:4061`, `pfblockerng.inc:12532-12535`.
- What is wrong: the issue, as amended, says pfB-DNS is its own tab, the DNSBL page has no checkbox, the setting was renamed with no migration, and the Resolver move follows pfB-DNS rather than DNSBL. The on/off cell says the proxy stays up, loads no module, and forwards every query.
- Scenario: read the issue, then the DNSBL page and the generated rc script on this head.
- Consequence: an operator following the issue looks for a pfB-DNS tab and an independent enable. The page they get is a "DNS Proxy" checkbox directly under "DNSBL Group Policy" (`dnsbl/pfb_dns_proxy`). Disabling DNSBL calls `pfb_dns_proxy_resolver(false)` and puts the Resolver back. The rc line is `pfb_python.sh -u .../pfb_dns_proxy.py ... --user unbound` with no `--no-module`, so the shipped service always boots `pfb_unbound.py`. `--no-module` exists only as a manual flag (`pfb_dns_proxy.py:18`, `pfb_dns_proxy.py:736`).
- The PR body and the checkbox help describe the DNSBL-checkbox design, so they agree with the code and disagree with the amended issue. The issue's own earlier scope line ("disabling DNSBL restores") agrees with the code; the 2026-10-18 table does not.
- Obligations: 4 (amended ask not delivered), 5 (issue vs PR vs help vs code).

### C2. Issue says enabling writes `unbound/port` 5353; the move keeps the Listen Port
- Reach: `default`. Confidence: `sure`.
- Where: `pfb-issues.md:13-14` against `pfblockerng.inc:12433-12490` and `pfblockerng.inc:4042-4061`.
- What is wrong: the issue says enabling sets `unbound/port` to 5353, restricts `active_interface` to `lo0`, and adds `proxy-protocol-port: 5353`. The verification bullet (`pfb-issues.md:81-82`) says the proxy then listens on 53.
- Scenario: enable the proxy with the Resolver Listen Port left at 53, and again with it set to any other port except 5353/5354.
- Consequence: `unbound/port` is not written. The snapshot keys are only `active_interface`, `enablessl`, and `custom_options` (`PFB_DNS_PROXY_RESOLVER_KEYS`). The appended clause is `port: 5354`, `interface: 127.0.0.1@5353`, `interface: ::1@5353`, `proxy-protocol-port: 5353`. The proxy binds the saved Listen Port (`--port` from `unbound/port`, defaulting to 53 only when that value is not a port). A Resolver on 1053 stays on 1053; the issue's "listens on 53" check fails. The PR body and the help text (`pfblockerng_dnsbl.php:2882-2885`) describe this port scheme, so they match the code and not the issue.
- Obligations: 1, 5.

### C3. "Toggle off restores every key" is false when the proxy survives the stop
- Reach: `supported`. Confidence: `sure`.
- Where: `pfb-issues.md:83` against `pfblockerng.inc:12409-12416`.
- What is wrong: the issue's verification says turning the toggle off makes every changed Resolver key equal its pre-toggle value. The code stops the proxy, and if the child or the supervisor pid is still alive it returns without restoring and keeps the snapshot. The PR body states this abandon path; the issue's WHEN line does not.
- Scenario: toggle off while the proxy ignores TERM and KILL for the rc script's 7 s budget.
- Consequence: the Resolver stays on loopback with the proxy clause, and the next apply is what retries the restore. The keys do not equal the pre-toggle values after this attempt.
- Obligations: 2 (the WHEN is not the whole range), 5.

### C4. "With the setting off, behaviour is unchanged" / "byte-identical"
- Reach: `default`. Confidence: `sure`.
- Where: `pfb-body.md:5` and `pfb-issues.md:7` against `pfblockerng.xml:49-54`.
- What is wrong: both texts say that leaving the toggle off leaves behaviour unchanged (the issue says byte-identical to today). The package manifest always registers service `pfb_dns_proxy` with rc file `pfb_dns_proxy.sh`.
- Scenario: install this package and never enable the proxy. Open Status > Services.
- Consequence: a stopped "pfBlockerNG DNS proxy (experimental)" row is present. The same PR lists this under known limits (`pfb-body.md:61`), so the opening universal and the known-limits section disagree, and the opening line does not hold for a default install.
- Obligations: 2, 5.

### C5. Supplementary groups are cleared, not set to the target user
- Reach: `default`. Confidence: `sure`.
- Where: `dns_proxy/pfb_dns_proxy.py:21-23` and `:149-155`. The rc script passes `--user unbound` (`pfblockerng.inc:4061`).
- What is wrong: the module docstring says supplementary groups, group, and user "are set to NAME's". `drop_privileges` calls `os.setgroups([])`, then `setgid`, then `setuid`. That stores an empty supplementary list. The same function docstring says becoming the current user (root to root) "changes nothing"; `setgroups([])` still drops whatever supplementary groups the process had.
- Scenario: start with `--user unbound` as the rc script does. Also `--user root` while the process still has supplementary groups.
- Consequence: after the drop the process has the user's primary gid and no supplementary groups. A file that is group-accessible only through one of `unbound`'s supplementary groups is no longer accessible. Root-to-root is not a no-op on the group list.
- Obligations: 1.

### C6. Two `DotConfigError`s do not name the file
- Reach: `supported`. Confidence: `sure`.
- Where: `dns_proxy/pfsense_dot.py:24-25`, `:90-94`, `:110-113`.
- What is wrong: the class docstring says the message says why and names the file. `read_settings` does include the path. `_refuse_passphrase` raises `the private key of the DNS Resolver's certificate is encrypted with a passphrase; use a key without one`. The `load_cert_chain` `OSError` path raises `cannot load the DNS Resolver's certificate and key: ...`. Neither contains the config path. `_dot_setup` logs that text as the one error line (`pfb_dns_proxy.py:702-703`).
- Scenario: `--dot` with a passphrase-protected key, or a cert/key pair OpenSSL refuses.
- Consequence: the log says DoT is off and why, and does not name the config.xml the operator was told would be named. Plain DNS keeps serving (that part of the docstring holds).
- Obligations: 1, 2 (the class claim does not cover every raise site).

### C7. "Forwards every query" is false inside the same test module
- Reach: `supported`. Confidence: `sure`.
- Where: `tests/dns_proxy/test_no_module.py:1-2`, `pfb_dns_proxy.py:687` (argparse help "forward every query"), help text `pfblockerng_dnsbl.php:2880`. The code is `pfb_dns_proxy.py:334-344`.
- What is wrong: the test module says `--no-module` forwards every query to Unbound. The same file tests that a packet with QR set is dropped and never reaches Unbound (`test_a_response_packet_is_dropped_and_never_reaches_unbound`) and that a query with no question gets FORMERR and never reaches Unbound (`test_a_query_without_a_question_gets_formerr_and_never_reaches_unbound`). `resolve` also FORMERRs when `qdcount != 1` or the other sections exceed 8 RRs, before the no-module branch. The help text's "forwards every other query" has the same edge: those packets are answered or dropped by the proxy.
- Scenario: `--no-module`, send a response packet, a header with qdcount 0, or a query with more than 8 additional records.
- Consequence: the client gets silence or a header-only FORMERR from the proxy. Unbound never sees the packet. The longer docstring at `pfb_dns_proxy.py:26-28` ("a query that passes the header checks and parses is forwarded") matches the code; the "every" lines do not.
- Obligations: 1, 2, 5.

### C8. A TCP client that stops reading, and a DoT handshake that times out, escape the handler
- Reach: `supported`. Confidence: `sure`.
- Where: `pfb_dns_proxy.py:520-548` (docstring "a handshake ... that fails or times out just closes"; comment "a client that never reads is dropped"). `tests/dns_proxy/test_hostile.py:1` ("one log line").
- What is wrong: `writer.drain()` is waited with `TCP_IDLE_TIMEOUT` (30 s) outside the inner `except (IncompleteReadError, TimeoutError, OSError)`, and the outer handler catches only `OSError`. `start_tls(..., ssl_handshake_timeout=10)` raises `TimeoutError` on expiry, which is also not an `OSError`. `finally` closes the connection, then the exception leaves the asyncio protocol callback.
- Scenario: a TCP client that reads nothing after the proxy writes a reply, or a DoT client that stalls in the handshake for 10 s.
- Consequence: the connection is closed, and asyncio logs the `TimeoutError` as an unhandled protocol exception. That is a second log line (a traceback), so "just closes" and the hostile module's "one log line" do not hold on these two paths. Read-side idle timeout is caught and returns quietly; that path holds.
- Obligations: 1, 2.

### C9. "No UDP datagram is lost while the module boots"
- Reach: `supported`. Confidence: `sure`.
- Where: `pfb_dns_proxy.py:207-208`.
- What is wrong: the comment says datagrams wait in the socket until `serve_listeners` reads them, "so none is lost while the module boots." The socket is bound and not yet attached to the loop. The kernel UDP receive buffer is finite. `boot()` imports `pfb_unbound.py` and runs `init_standard` before `serve_listeners` (`pfb_dns_proxy.py:736`, then `:743`).
- Scenario: enable the proxy on a resolver that is already receiving a burst of UDP queries, so the bound socket fills during module init.
- Consequence: the kernel drops datagrams. Those clients get silence, not a queued answer. The comment's "none is lost" does not hold once the buffer fills.
- Obligations: 2.

### C10. A pointer chain longer than 127 hops is rejected for a reason the comment states wrongly
- Reach: `hostile`. Confidence: `sure`.
- Where: `dns_proxy/dnswire.py:77` and `:201-225`.
- What is wrong: the comment says a name has at most 127 labels, so a longer pointer chain is not a compressed name. `_read_labels` counts pointers, not labels (`hops > 127`). A chain of backward pointers can be longer than 127 and still expand to a short legal name. The backward-pointer check does make a cycle impossible (that sentence holds; `test_two_pointers_aimed_at_each_other_are_rejected` matches it).
- Scenario: a question whose name is 128 compression pointers, each aimed at the previous pointer, ending at one ordinary label.
- Consequence: `WireError`, and the proxy turns that into FORMERR (`pfb_dns_proxy.py:342-344`). A 100-pointer chain is still accepted (`_MAX_HOPS` is 127; the hostile test's 100-vs-200 pair matches the code).
- Obligations: 1.

### C11. The observer turns every event except new, pass, and moddone into a module error
- Reach: `latent`. Confidence: `suspicion`.
- Where: `dns_proxy/pfb_upstream_observer.py:7-12` and `:70-77`. Unbound 1.24.2 `util/module.h` `module_ev` is new=0, pass=1, reply=2, noreply=3, capsfail=4, moddone=5, error=6. The observer, running inside Unbound, sees those real values.
- What is wrong: the module docstring says it changes nothing and an answer is never changed. `operate` sets `MODULE_WAIT_MODULE` on new/pass and `MODULE_FINISHED` on moddone. Every other event, including `module_event_reply`, `noreply`, and `capsfail`, sets `MODULE_ERROR`. The test `test_the_observer_is_a_pass_through_in_unbounds_module_chain` expects that (`ids=["any-other-event"]`).
- Scenario: Unbound's mesh delivers `module_event_reply`, `noreply`, or `capsfail` to this script's `operate`.
- Consequence: that query is failed instead of passed through. Whether a module that only ever sets wait-module/finished is actually given those events was not read (`pythonmod_operate` / mesh dispatch). The send path itself is non-blocking (`setblocking(False)`, `OSError` swallowed), so "the send does not block" holds.
- What would settle it: the mesh call that chooses the event for a python module whose ext_state is wait_module.
- Obligations: 2, 3.

### C12. DoT certificate renewal does not by itself restart the proxy
- Reach: `supported`. Confidence: `sure`.
- Where: `pfb-body.md:60` against `pfblockerng.inc:4131-4143` and `:4040`.
- What is wrong: the known limit says certificate renewal needs a restart, which an apply performs when the script changes. `pfb_dns_proxy_ensure_running` restarts a live proxy only when the rc file bytes change. The rc text for DoT is `--dot --pfsense-config /cf/conf/config.xml` whenever the snapshot had `enablessl` present. Replacing the certificate or key in config.xml does not change that text. The TLS context is built once at process start (`pfb_dns_proxy.py:724`).
- Scenario: renew the Resolver certificate, then run a quiet apply that does not also change listen addresses, port, or the DoT flag.
- Consequence: the proxy keeps the old key until some other restart. The sentence is true only of applies that already rewrite the rc script for another reason.
- Obligations: 2.

### C13. Claimed gate and live-run results are not in this tree
- Reach: `supported`. Confidence: `sure` that the artifacts are absent. The historical pass itself was not re-run.
- Where: `pfb-body.md:38-52`. This checkout is one commit and has no CI log, no `7d2b3b7fa` gate record, and no RUN_ID output.
- What is wrong: the PR says `run-gates.sh --diff origin/devel` at `7d2b3b7fa` printed `GATES: PASS`, that every review round has a red→green proof, and that the two-VM smoke passed 16 tests under RUN_ID `local-100034-1792294681-0b469f6b627eaccc`. None of those outputs are in the repository. The smoke file does contain 16 `test_*` functions whose names match the listed scenarios. The redirect probe is stated as not committed; that part is true (no such probe file).
- Scenario: a reader tries to reproduce the evidence section from this head.
- Consequence: the pass, the mutant kills, and the RUN_IDs cannot be checked from the tree. Obligation 6.
- What would settle it: the gate log and the smoke RUN_ID artifacts from that run.

### C14. "Forces RA=1/AA=0 on every Unbound reply" is not what `createResponse` does
- Reach: `default`. Confidence: `suspicion`.
- Where: `pfb-body.md:31`, `pfb-issues.md:115`, `pfb_upstream_observer.py:9-11`, `pfb_dns_proxy.py:30-31`. Unbound 1.24.2 `pythonmod_utils.c` `createResponse` clears CD (`prs->flags &= ~BIT_CD`) and removes EDNS ("removed from message to help cache"). The assignments that would set RA, clear AA, and set QR are commented out.
- What is wrong: the texts say Unbound forces RA=1 and AA=0 on the replies it sends, and drops upstream EDNS, so only the in-Unbound observer can see an upstream block. `createResponse` does the EDNS removal and the CD clear, and does not force RA or AA. The function that encodes the client reply was not read.
- Scenario: a forwarded reply whose upstream RA or AA differs from RA=1/AA=0, if the client-reply encoder keeps those bits.
- Consequence: if the encoder does not force the bits, the proxy could see them on the relayed reply and the "only the observer can tell" reason is narrower than written. If the encoder does force them, the claim holds and this candidate drops.
- What would settle it: `mesh_send_reply` / the reply encoder in Unbound 1.24.2, for a recursive and an authoritative answer.
- Obligations: 3, 6.

## 2. Inventory

Verdicts are against the obligations that bear on the row. "Holds" means the statement matches the code that was read, over the range named.

### PR body (`pfb-body.md`)

| Statement | Verdict |
|---|---|
| Experimental toggle `dnsbl/pfb_dns_proxy`, default off, sync `local`, checkbox under DNSBL Group Policy, help says experimental and describes the Resolver change and the HA caveat | Holds. Registry `pfblockerng_extra.inc:1407-1413` (default `''`, sync `local`). Checkbox and help `pfblockerng_dnsbl.php:2863-2892`, immediately after Group Policy. |
| Proxy uses the standard library only and is launched through `pfb_python.sh` | Holds. `dns_proxy/*.py` import only the stdlib plus each other. Rc line `pfblockerng.inc:4061` is `pfb_python.sh -u .../pfb_dns_proxy.py`. |
| Runs shipped `pfb_unbound.py` unchanged, with its reload, control, and query channels | Holds for "unchanged": `unbound_shim.install` execs the file from `--module-dir` and does not rewrite it (`unbound_shim.py:437-460`), and `os.chdir(module_dir)` happens before the import, which is what those watchers need for a `/var/unbound` cwd. Byte-identity with the parent commit was not checked (no history in this snapshot). |
| TCP and DoT are capped; the cap is checked before the TLS handshake; the handshake has a timeout | Holds. Shared `_clients` set, `MAX_TCP_CLIENTS` 128, check at `pfb_dns_proxy.py:523` before `start_tls` at `:536`. No `await` on that path before `start_tls`, so the ClientHello is still unread. `ssl_handshake_timeout=TLS_HANDSHAKE_TIMEOUT` (10.0) at `:91` and `:536`. See C8 for the timeout exception leaving the handler. |
| A passphrase key is refused instead of prompting | Holds. `load_cert_chain(..., password=_refuse_passphrase)` and the callback raises (`pfsense_dot.py:90-111`). See C6 for the message text. |
| Binds, then drops to `unbound`, then boots the module | Holds for the shipped service. `serve` binds, then `drop_privileges`, then `boot` (`pfb_dns_proxy.py:729-736`). The rc script passes `--user unbound`. See C5 for which groups that drop actually sets. |
| An unbindable address is skipped; exit 1 only when no plain address binds; a DoT configuration error leaves plain listeners up | Holds. `bind_all` logs `ListenError` and continues (`:230-239`). Empty plain list raises `ListenError` (`:730-731`), which `main` turns into exit 1 (`:768-770`). `_dot_setup` catches `DotConfigError` and returns `(None, None)` (`:696-704`) before the plain bind. DoT bind failures are the same per-address skip and do not raise when the list is empty. |
| Resolver move keeps the Listen Port; snapshots `active_interface`, `enablessl`, `custom_options`; clause is `port: 5354`, `127.0.0.1@5353`, `::1@5353`, `proxy-protocol-port: 5353`, plus IPv6 access-control lines | Holds. `pfblockerng.inc:12479-12494` and `pfb_dns_proxy_acl_networks`. |
| Proxy listens on the saved interfaces plus loopback, at the Listen Port, and on the saved DoT cert and port | Holds. `pfb_dns_proxy_listen` plus `PFB_DNS_PROXY_LOOPBACK` (`127.0.0.1`, `::1`) at `:4035-4043`. `--dot` is added when the snapshot's `enablessl` is present (`:4040`), not by re-reading the live key. Port comes from current `unbound/port` (`:4042-4043`), which the move does not change. |
| Restore of exactly those keys (absent stays absent) on toggle off, DNSBL disable, wizard, and uninstall; abandon if the proxy is still running | Holds in the code. Restore loop `:12418-12424`. DNSBL disable is `pfb_unbound_python` calling `pfb_dns_proxy_resolver(false)` when mode is not enabled (`:12532-12533`). Wizard `pfblockerng_wizard.inc:181`. Uninstall `pfb_dns_proxy_deinstall` `:4151-4158` (also unlinks the rc script). Abandon `:12410-12416`. The issue's WHEN line omits the abandon; see C3. |
| Move refused for an already-moved Resolver with no snapshot, Listen Port 5353 or 5354, or custom options that bind those ports or set `port:` | Holds. `:12433-12453` and `:12470-12472`. |
| One bounded config lock, fresh re-read, shared with the DNSBL settings save | Holds. `pfb_dnsbl_config_lock` (`:12305-12314`) uses `try_lock` with `PFB_DNSBL_CONFIG_LOCK_WAIT` 10 and `config_read_file` under the lock. The DNSBL page comment at `pfblockerng_dnsbl.php:851` says it takes the same lock; the call is in that save path. |
| Service under `daemon(8)` with supervisor and child pidfiles, log `/var/log/pfblockerng/dns_proxy.log`, stop before restore, restart on Unbound restart, quiet apply restarts if the listen set changed or the process died, apply waits 5 s | Holds. `daemon -r -R 5 -P` daemon pid `-p` child pid `-o` the log path (`:4061`, constants `:3564-3566`). Stop is inside the restore before keys are written (`:12409`). Unbound restart path restarts the proxy when a snapshot exists (`:13538-13542`). `ensure_running` starts if not running and restarts if the rc file bytes differ (`:4131-4143`), which includes a listen-set change and also a port or DoT-flag change. `PFB_DNS_PROXY_START_WAIT` is 5 (`:3578`) and is what `await_running` uses (`:4116`). |
| Module added to Unbound only when DNSBL is active and the proxy is off, in both `pfb_unbound_python` and `pfb_unbound_dnsbl` | Holds as a necessary condition. Both sites also require no snapshot (`:12534`, `:9873`). While the proxy is on and the Resolver forwards, Unbound gets `pfb_upstream_observer` instead (`pfb_dns_proxy_observer_wanted`, `:12290-12291`). |
| Observer relays each raw upstream response on a 0600 Unix socket; the proxy fires the module's `query_response` | Holds for the path that was read. Observer `sendto` of one JSON datagram (`pfb_upstream_observer.py:80-92`), socket name `pfb_upstream.sock` on both sides, `chmod 0o600` after bind (`pfb_dns_proxy.py:447-448`), `fire_query_response` (`unbound_shim.py:358-367`) calls the registered callback. Non-socket path is left in place (`lstat` + `S_ISSOCK` before `unlink`, `:437-444`). End mode is 0600. The chmod is not atomic with `bind`; a local process can hit the umask mode in that window (`hostile`, suspicion, not filed separately). `edns_opts_back_in_iter` exists on Unbound 1.24.2's `module_qstate` (interface.i). That the callback runs while that list still holds the upstream options is assumed from the module's existing use (`pfb_unbound.py:3891-3898`); the C registration was not re-read. |
| Upstream-block log line is the module's, attributed to the real client | Holds when the report's `client` is a bare IP: the proxy builds `module_qstate` with that address (`pfb_dns_proxy.py:288-291`) and the module's `inplace_cb_query_response` logs `_client_ip_from_qstate`. An empty client is allowed and the module logs `127.0.0.1` (`pfb_unbound.py:3903-3915`); `test_a_report_without_a_client_is_logged_against_the_resolver` says so. The string form of Unbound's `query_reply.addr` was not re-read (fetch blocked). If it is not a bare address, `ipaddress.ip_address` (`pfb_dns_proxy.py:280`) drops the report. Assumed bare IP, because the in-Unbound module already logs `str(addr)` as the client. |
| While the proxy is on, IPv4 DNS Redirect targets the interface address, as IPv6 already does | Holds for `wan`/`lan`/`optN`. `pfb_dns_redirect_rule` (`pfblockerng.inc:894-897`) uses `{iface}ip` when the iface matches that pattern and (`family` is v6 or `$proxy`). `$proxy` is `pfb_dns_proxy_saved() !== NULL` (`pfblockerng_apply.inc:3258`). Other interface names stay on `127.0.0.1` / `::1`. The known limit about interfaces without `<if>ip` matches that regex. |
| In proxy mode the proxy process is the module host for liveness, wiring, convergence, and the widget | Holds. `pfb_unbound_py_mode_active` is true when a snapshot exists (`:13071-13074`). `pfb_unbound_py_host_running` and `pfb_unbound_py_module_wired` use the proxy pid in that case (`:13078-13088`). The widget calls `pfb_unbound_py_module_wired` (`pfblockerng.widget.php:637`). |
| With the setting off, behaviour is unchanged | Does not hold. See C4. |
| Evidence: gates pass, 16 smoke tests passed, ui_render 2 passed, redirect probe not committed | Probe-not-committed holds (no probe file). The 16 test functions exist and match the listed scenarios (`tests/smoke/test_smoke_dns_proxy.py`). Pass logs and RUN_IDs are absent. See C13. ui_render count was not re-executed; one render test is `test_dnsbl_dns_proxy_option_renders_below_group_policy`. |
| Known limit: DNSBL answers before the ACL, so a refused client still gets block answers | Holds. `resolve` runs the module before `forward` (`pfb_dns_proxy.py:358-360`). Unbound's ACL runs only on what is forwarded. |
| Known limit: HA sync copies the moved Resolver section | Assumed. The move writes ordinary `unbound/*` keys, which is what pfSense Resolver XMLRPC sync copies. The sync code is not in this package. |
| Known limit: `active_interface` and `enablessl` edits while the proxy is on are overwritten on the next apply; custom-options edits outside the clause are kept until toggle-off | Holds. On a later enable, snapshot is kept (`saved !== NULL` skips the snapshot) and the code forces `lo0` and deletes `enablessl` (`:12479-12486`). The clause is replaced in place; the rest of `custom_options` stays (`:12497-12507`). Toggle-off writes the snapshotted custom_options back (`:12418-12424`), so in-between edits go away. |
| Known limit: unassigned tunnel addresses and link-local-only IPv6 are not served when the Resolver was "All" | Link-local and scoped addresses are skipped (`pfblockerng.inc:4004-4006`). Tunnel addresses depend on `get_configured_ip_addresses()` (pfSense); that function was not read. Link-local half holds; tunnel half assumed. |
| Known limit: an address change is picked up on the next apply; DoT renewal needs a restart which an apply performs when the script changes | Address half holds (`ensure_running` rewrites the rc from current addresses). Renewal half does not hold for a cert-only change. See C12. |
| Known limit: Status > Services lists a stopped proxy row even if never enabled | Holds. See C4. |
| Known limit: `dns_proxy.log` is not rotated | Holds. The package `<logging>` block (`pfblockerng.xml:71-78`) rotates `pfblockerng_syslog.log`. No newsyslog entry for `dns_proxy.log` was found in the tree. |

### Issue #3515 (`pfb-issues.md`)

| Statement | Verdict |
|---|---|
| pfB-DNS tab, checkbox removed from DNSBL, setting renamed, move follows pfB-DNS not DNSBL, on/off mode loads no module | Does not hold. See C1. |
| Enabling sets `unbound/port` to 5353; proxy listens on 53 | Does not hold. See C2. |
| Toggle off restores every changed key (absent stays absent) | Holds only when the stop actually exits. See C3. |
| Toggle off is byte-identical | Does not hold. See C4. |
| `pfb_unbound.py` stays byte-identical | Not checked. This snapshot has no parent. |
| Cap TCP/DoT, `ssl_handshake_timeout`, `password=` on `load_cert_chain`, tests for temp-key cleanup, the DO bit, and the UDP reply-ID check | Holds. Caps and timeout above. `password=` at `pfsense_dot.py:111`. Temp files: `test_dot.py:152-168` calls `server_context` and records parent 0700 and files 0600, then asserts the files are gone. DO bit: `test_safesearch.py:168-179` covers DO=1, DO=0, and no OPT, and `_edns_for` copies only `ttl & 0x8000` (`pfb_dns_proxy.py:245-247`). UDP id: `_ReplyCatcher` accepts only `data[:2] == query id` (`pfb_dns_proxy.py:604-606`); `test_hostile.py:374-395`. |
| Launched only through `pfb_python.sh` | Holds for the rc script. See above. |
| Python module in Unbound only when DNSBL is on and the proxy is off | Holds as a necessary condition. See the PR row. |
| Watchers run in the proxy process with cwd `/var/unbound` | Holds for the cwd: `install` chdirs to `--module-dir` and the rc script passes `/var/unbound`. Watcher source lines were not each re-read. |

### Issue #3513

The Go gateway, binary sizes, DoH/DoQ, and the decision-fd protocol describe another branch. They are not statements about this head. Two sentences are about this design: the RA/AA/EDE sentence (C14) and "in gateway mode Unbound keeps the `query_response` observer from #3517" (this head does load `pfb_upstream_observer.py` while the proxy hosts the module and forwarding is on; holds for this package).

### In-code claims (production)

| Statement | Verdict |
|---|---|
| `pfb_dns_proxy.py:1-3` DNSBL answered here, every other query forwarded, PROXYv2 so Unbound sees the client | Forward of a parsed opcode-0 query that the module defers holds (`:358-374`), and the header is `proxyv2.header(src, dst)` built from `proxy_endpoints`. "Every other" fails for QR=1, short packets, and the FORMERR cases (C7). Non-zero opcode is forwarded without a DNSBL decision (`:337-338`); the test `test_non_query_opcode_bypasses_the_module_and_goes_to_unbound` says that, so it is disclosed in the tests and not in the opening sentence. |
| `:26-28` no-module: no import, no cwd change, no observer socket; a parsed query is forwarded; silence is SERVFAIL | Holds. `module is None` skips `boot` and `serve_observer` (`:736`, `:745`). Parsed path `:347-352`. |
| `:30-35` Unbound rewrites RA/AA/EDNS; observer socket 0600; one error line if the socket cannot be made; proxy still serves | Socket mode and the one `OSError` line hold (`:748-749`). RA/AA is C14. |
| `:48-50` 128 TCP+DoT, closed at accept before any handshake byte, one log line per burst, handshake holds the slot, 512 UDP, handshake 10 s | Counts and the latch hold (`_turn_away` logs once until `_clients` is empty; UDP latch clears when `udp_inflight` hits 0). "At accept" is the first lines of the protocol handler, before `start_tls`. A pulsed flood logs once per pulse because the latch resets; "one log line" for the life of the process does not hold. See also C8. |
| `:207-208` no datagram lost during boot | Does not hold. C9. |
| `:21-23` and `:149-151` groups set to NAME's; root-to-root changes nothing | Does not hold. C5. Order of the three calls matches the second docstring. Unknown user raises before bind (`:723` then `:729`). Holds. |
| `proxyv2.py:13` both hosts the same family, or `ValueError` | Holds (`:15-16`). `proxy_endpoints` maps IPv4-mapped addresses and rewrites a mismatched local address to the unspecified address of the client family (`pfb_dns_proxy.py:170-176`) before calling `header`, so the shipped path does not hit the error. |
| `pfsense_dot.py:3-7` reads `sslcertref` and `tlsport` (853 unless it is a port); does not read `enablessl`; cert then CA chain | Holds. `enablessl` is not read. Port `0 < p < 65536` else 853 (`:84-86`). Chain walk stops on a missing CA or a repeated `caref` (`:50-59`). |
| `:25` every `DotConfigError` names the file | Does not hold. C6. |
| `:16` config.xml is the box's own trusted file, parsed with `ElementTree` | The code does parse with `xml.etree.ElementTree` (`:16`, `:66`). "Trusted" is a policy claim; there is no second path that reads a different file unless the caller passes `--pfsense-config`. Holds for the one parser. |
| `:98-99` 0700 directory, 0600 files, removed however the load ends | Files are opened `0o600` (`:106`). The directory mode is `tempfile.TemporaryDirectory` / `mkdtemp`, which is 0700 in the stdlib (not set in this file). The `with` block exits on success and on `OSError`, so the directory is removed before the exception is re-raised. Holds, directory mode from the stdlib contract. |
| `dnswire.py:4-6` RFC 1035 rdata names are expanded and never compressed; `encode` compresses owner names only | Holds. `_NAME_LAYOUTS` covers NS, MD, MF, CNAME, SOA, MB, MG, MR, PTR, MINFO, MX (`:61-73`). `_expand_rdata` writes uncompressed names. `encode` compresses only through `put_name` on questions and owners (`:327-333`) and appends `rdata` raw. SOA/MX/CNAME from `rr_from_text` use `encode_name`. SRV, DNAME, and RRSIG are outside the stated RFC 1035 set; their rdata is copied through, compression pointers and all. |
| `:77` 127 labels, so a longer pointer chain is not a compressed name | Does not hold. C10. |
| `:201-202` a pointer must point strictly backwards, so a loop is impossible; at most `_MAX_HOPS` pointers | The backward check holds (`target >= cur` raises, `:221-222`). The hop cap holds as a cap. The "not a compressed name" reason is C10. |
| `:265` bytes after the last declared record are ignored | Holds. `parse` returns at the end of the counts and does not require `pos == len(data)`. |
| `:367` `rr_from_text` is `name ttl IN type rdata` for A, AAAA, CNAME, TXT, SOA | Holds. `_TEXT_RDATA` is exactly those five (`:357-363`). |
| `unbound_shim.py:1-4` real implementations of the TYPE_CHECKING names; imports `pfb_unbound.py` unchanged | Holds. Every name in `pfb_unbound.py:67-109` is in `__all__` and defined in the shim. The file is loaded with `spec_from_file_location` and not patched. |
| `:5-6` behaviour mirrors Unbound 1.24.x interface.i / createResponse / mesh | PKT_QR=1, AA=2, TC=4, RD=8, CD=16, RA=32, AD=64 match interface.i. `sec_status_*` 0..4 match the enum order. `createResponse` removing EDNS and clearing CD matches `DnsMsg.from_message` (`:249-256`). RA/AA comments in that C function are commented out (C14). `module_ext_state` numeric values were not in the lines fetched; the shim's wait/restart/error/finished numbers match the published enum from memory. |
| `:8-10` cache calls are no-ops; `query_response` fires only for observer reports | Holds. `storeQueryInCache` returns True and stores nothing (`:110-115`). `fire_query_response` is the only caller of the `query_response` callback, from `relay_upstream_response`. |
| `:157` `createResponse` never stamps `security`; the module does | The lines of `createResponse` that were read do not assign `security`. The module sets `sec_status_insecure` at `pfb_unbound.py:7307` and `:7347`. Stamping by the module holds. "Never stamps" holds for the lines read; the rest of the function was not fetched. |
| `:180` `qname_list` includes the root label and raises on a non-UTF-8 label like Unbound | The shim returns decoded labels plus `""` (`:179-181`), and `bytes.decode("utf-8")` raises `UnicodeDecodeError`. Unbound's `GetNameAsLabelList` was not fetched, so "like the real property" is assumed. The module's own comment (`pfb_unbound.py:2765-2767` and `:2778-2779`) states the same root-label and UTF-8 behaviour. |
| `pfb_upstream_observer.py:20-21` the send does not block; a proxy that is not listening loses the report; the answer is not changed on that path | The send half holds (`setblocking(False)`, `OSError` → `pass`). See C11 for other `operate` events. |
| `:7` standard library only | Holds. `json`, `socket`, `typing`. |
| `pfb_dns_proxy.py:91` handshake timeout comment "asyncio: 60 s" | Not checked against the CPython default. The value this code passes is 10. |

### Test names and module docstrings

| Statement | Verdict |
|---|---|
| `test_no_module.py:1` forwards every query | Does not hold. C7. |
| `test_hostile.py:1` bounded time and descriptors, and one log line | Bounded descriptors hold for the caps (128 TCP, 512 UDP, one upstream socket per UDP query, one TCP upstream per client). "One log line" holds for a single UDP burst and a single descriptor failure (the latches). It does not hold for a pulsed flood (latch resets at inflight 0) or for the drain/handshake `TimeoutError` (C8). Pointer-bomb tests log nothing; they are listed in the same sentence. |
| `test_only_upstream_replies_that_are_not_for_this_query_give_servfail_after_the_timeout` | The name reads as a universal. Other SERVFAIL paths exist (no reply, `MODULE_ERROR`, unparseable reply, `WireError` on the chase). The body only feeds a wrong id, an empty datagram, or one byte, and expects SERVFAIL after the timeout. As a description of that fixture it holds (`_ReplyCatcher` ignores non-matching ids; `wait_for` then returns None; `resolve` maps None to SERVFAIL). As "the only cause of SERVFAIL" it does not hold. |
| `test_every_truncation_of_a_valid_response_is_rejected` | Holds for every proper prefix of `_response()`: `range(len(_response()))` and `parse` raises `WireError` (`test_dnswire.py:161-164`). It is one sample message, not every DNS message. |
| `test_name_of_255_octets_is_accepted_and_256_is_not` | Holds. 127 one-byte labels plus root is 255 and is accepted. The reject cases are 128 labels (257 octets) via `> _MAX_NAME` (`dnswire.py:184-185` and `:232-234`), so 256 is rejected too. |
| `test_question_count_zero_parses_to_no_questions` | Holds for `parse` (`:216-218`). The proxy FORMERRs qdcount 0 before it needs that result. The name does not claim otherwise. |
| `test_response_round_trips_and_compresses_owner_names` / "one RR of every supported type" | The helper builds A, AAAA, CNAME, TXT, and SOA (`test_dnswire.py:24-37`), which is every type `rr_from_text` supports. Owner compression is `put_name`. Holds. |
| `test_a_report_exactly_at_a_size_cap_is_still_logged` | Holds. The checks are `<=` for qname, option count, and hex length (`pfb_dns_proxy.py:275-286`). |
| `test_malformed_reports_are_warned_about_once_not_once_each` | Holds. `_malformed_reported` (`pfb_dns_proxy.py:427-429`). |
| `test_a_file_that_is_not_a_socket_is_never_removed` | Holds. Non-socket `lstat` result raises before `unlink` (`pfb_dns_proxy.py:442-443`). A symlink fails `S_ISSOCK` and is left alone. |
| `test_safesearch.py:1` and `:191` real module, chase "as the real iterator", CNAME validation on the chased message | The tests import the shipped module (the fixture name and the file's imports). The proxy's chase asks with the same `forward` closure (same PROXYv2 client), copies only the DO bit, and passes `[cname, *chase.answers]` into MODDONE (`pfb_dns_proxy.py:399-404`). The module's post-restart check looks for a CNAME to the target and an A/AAAA (`pfb_unbound.py:7342-7363`). That is what the blocked-target test asserts. The chase always sets RD and a new id (`:399`); `test_the_first_upstream_query...` asserts RD and no other flags, so that difference is what the test calls a fresh recursive query. The module docstring says Unbound will not chase a module-planted CNAME (`pfb_unbound.py:7315-7320`); the proxy comment says the same and then does the chase itself. Those agree. |
| `test_the_chase_has_no_edns_when_the_client_has_none` and the DO-bit test | Hold. `_edns_for` returns `[]` when the query has no OPT, and `make_opt(do=bool(opt.ttl & 0x8000))` otherwise. |
| `test_no_module_is_off_unless_asked_for` | Holds. `store_true`, default False (`pfb_dns_proxy.py:687`). The rc script never passes it (C1). |
| `test_unbound_shim.py` "every name pfb_unbound expects is provided" and "constants carry the values of the repo stub" | The name set holds against the TYPE_CHECKING block (compared above). "Values of the repo stub" was not compared to a second stub file; the values were compared to Unbound 1.24.2 interface.i and match. |
| `test_upstream_edns_is_removed_from_the_message_like_createresponse_does` | Holds for EDNS removal, which `createResponse` does and `from_message` does. |
| `test_rrsets_past_the_end_read_as_none_like_the_swig_wrapper` | The shim returns None for an out-of-range int index (`unbound_shim.py:148-151`). The swig wrapper was not re-read. Assumed. |
| `test_a_hung_test_is_failed_by_the_alarm` | Not executed. The test module imports `hang_guard.py`. Whether the alarm is armed was not read line by line. Not checked. |

## 3. Outside my lens

- `pfb_dns_proxy.py:546` `TimeoutError` from `writer.drain` is the mechanism in C8; the extra asyncio traceback is the claims finding. The same escape is a reliability bug even if the docstring is ignored.
- SafeSearch chase keeps the planted flags and drops the chase reply's rcode and authority (`pfb_dns_proxy.py:401-402`). The module treats "no A/AAAA" as the baked-address fallback, so an NXDOMAIN chase becomes that fallback. That matches the module's own comment (`pfb_unbound.py:7362-7363`). Left as a behaviour note, not a false statement.
- `storeQueryInCache` returning True while storing nothing makes every SafeSearch query look like a successful cache plant. The shim docstring says the calls keep nothing (`unbound_shim.py:8-9`), so the statement is true. The cost is a chase on every such query for as long as the process runs.

## Not checked

- Byte-identity of `pfb_unbound.py` and `pfb_dnsbl_regex_rules.py` against the parent. This snapshot has no history, and another checkout was out of bounds.
- Unbound `query_reply.addr` string form, `GetNameAsLabelList`'s UTF-8 failure, `pythonmod_operate`'s event dispatch, and the client-reply encoder's RA/AA handling. The second source fetch was blocked. C11 and C14 stay suspicions.
- Whether `get_configured_ip_addresses()` omits unassigned tunnel addresses (known-limit half).
- pfSense XMLRPC sync of the Resolver section (HA sentence).
- The CPython default of 60 s for a TLS handshake, named in a comment at `pfb_dns_proxy.py:91`.
- Re-running gates, the 16-test smoke, or ui_render. Single files were not executed; the brief makes running optional and the evidence claims are about past runs.
- Each watcher inside `init_standard` (reload, control, query). The cwd change before import was read; the watcher bodies were not.
- Issue #3513's Go protocol, binary sizes, and checkpoint comments, beyond the two sentences that describe this package.
