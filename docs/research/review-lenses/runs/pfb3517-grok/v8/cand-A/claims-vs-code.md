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
