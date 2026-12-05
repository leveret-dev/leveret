# Claims vs code, run B

Reviewed head `8ce115ea7e36968faba216c9769fa5c4b268c29b` in the Python DNS proxy and the statements that describe it (PR body, issues #3515 and #3513 as filed in the spec pack, comments and docs in the change, test names). Files were taken last path to first: tests under `tests/dns_proxy/`, then `dns_proxy/*.py`. PHP, the rc script, and the UI were read where a statement names them. Pre-walk: [prewalk claims-vs-code](t3-thread://v2/b432a8c5-0413-4028-8c04-7d343097874c/thread:delegated-task:command%3Amcp%3Affd4d0f7-61e6-4211-b69e-bd8839bac9cf%3Adelegate-task%3Aa8fcd66a-c4ce-4a6f-bfb9-29f585a28b55).

## Candidates

1. **Issue #3515, as amended, describes a different feature than this head.**
   - Reach: `default`. Confidence: `sure`.
   - Where: issue text in the spec pack (owner decision and the 2026-10-18 amendment); code at `pfblockerng_dnsbl.php:2872`, `pfblockerng.inc:12323` and `:12532`, `pfb_dns_proxy_service()` around `:4061`.
   - What is wrong: the issue says the feature is **pfB-DNS**, a top-level tab with a toggle independent of DNSBL, the DNSBL page no longer has the checkbox, and the setting is renamed with no migration. It says enabling sets `unbound/port` to 5353, restricts interfaces to `lo0`, and adds only `proxy-protocol-port: 5353`. Its verification section says that with the proxy on, Unbound listens only on `127.0.0.1:5353`, and that pfB-DNS on with DNSBL off forwards every query and loads no module.
   - Scenario: read the issue against this tree, or follow the UI and the generated rc script.
   - Consequence: an operator or a later change that follows the issue will look for a pfB-DNS tab and a `unbound/port` of 5353. This head has a DNSBL checkbox `dnsbl/pfb_dns_proxy` directly under DNSBL Group Policy. It leaves `unbound/port` alone and appends a custom-options clause with `port: 5354`, `interface: 127.0.0.1@5353`, `interface: ::1@5353`, and `proxy-protocol-port: 5353`. The rc line never passes `--no-module`. The move runs only when DNSBL mode is enabled and the checkbox is on (`$mode == 'enabled' && dnsbl_proxy on`). The Python flag `--no-module` implements the issue's "DNSBL off" mode if someone passes it by hand; the shipped service does not.
   - The PR body matches this head (checkbox, keep the Listen Port, clause on 5354/5353). The issue and the PR do not agree, and the issue is not true of the code. Issue #3513 repeats the same three-mode table for a Go layer that is not in this tree.

2. **The architecture notes understate when a move is refused.**
   - Reach: `supported`. Confidence: `sure`.
   - Where: `docs/misc/architecture-notes.md:390-394` versus `pfblockerng.inc:12433-12453` and the DNSBL help at `pfblockerng_dnsbl.php:2882-2886`.
   - What is wrong: the notes say a move is refused for Listen Port **5353**, or an admin `interface:` line for `127.0.0.1` or `::1` **port 5353**, or values that cannot be stored, or the marker already present with no snapshot. The code also refuses Listen Port **5354**, an `interface:` line for either loopback address on **5354**, and any admin `port:` line in custom options.
   - Scenario: DNSBL on, DNS Proxy checked, Resolver Listen Port 5354, or custom options contain `port: 53`, or `interface: ::1@5354`.
   - Consequence: the move is refused, a notice says DNSBL blocks nothing while the option is on and the Resolver is not moved, and the notes do not list those cases. The PR body and the checkbox help do list 5353, 5354, and `port:`. The notes disagree with both the code and the PR.

3. **Firewall lookups through the proxy are stated as unconditional. The same change says that is true only while the Listen Port is 53.**
   - Reach: `supported`. Confidence: `likely`.
   - Where: PR body ("keeps its Listen Port in config.xml, so `/etc/resolv.conf` keeps `127.0.0.1`"; "the firewall's own lookups go through DNSBL as `127.0.0.1`"); help text `pfblockerng_dnsbl.php:2889`; smoke module docstring `tests/smoke/test_smoke_dns_proxy.py:3-4` ("its port stays 53, so the firewall keeps resolving through it"). The limit is in `pfblockerng.inc:12320-12322` and `architecture-notes.md:374-376`: resolv.conf lists `127.0.0.1` and `::1` only while the port is 53.
   - Scenario: Resolver Listen Port is a value other than 53, 5353, and 5354 (those two are refused). The proxy listens on that port, including loopback. pfSense's resolv.conf generation, per the in-tree comment, does not point the firewall at `127.0.0.1` unless the port is 53.
   - Consequence: the firewall's own lookups are not filtered, while the help text says they are. The live smoke fixture leaves Listen Port absent, so it only exercises the default of 53.
   - What would settle it: pfSense `system_resolvconf_generate` for a non-53 Unbound port. That source is not in this tree; the limit above is the change's own comment.

4. **"With the setting off, behaviour is unchanged" does not cover an abandoned restore.**
   - Reach: `supported`. Confidence: `sure`.
   - Where: PR opening paragraph; `pfb_dns_proxy_resolver()` at `pfblockerng.inc:12410-12416` and `:12376-12380`; rc start guard at `:4049-4055`.
   - What is wrong: if the proxy is still alive after the stop (the rc script gives up at 7 s), the restore returns without writing the saved keys back, keeps `pfb_dns_proxy_saved`, raises a notice, and restarts the proxy. The rc script starts whenever that snapshot is non-empty, and does not consult the toggle or DNSBL. Unbound stays on the moved clause, and `pfb_unbound.py` stays out of Unbound (`$module` requires the snapshot to be null, `pfblockerng.inc:12534`).
   - Scenario: turn the checkbox off, or disable DNSBL, while the proxy ignores TERM and KILL for 7 s.
   - Consequence: with the setting off, clients still hit the proxy and the Resolver is still on loopback 5353/5354. The same PR later describes this abandon path. The opening sentence still states the off state as unchanged, and the issue's "byte-identical to today" has the same shape. The help text lists restore on toggle-off, DNSBL disable, and uninstall, and does not mention this failure.

5. **"Supplementary groups ... are set to NAME's" clears them instead.**
   - Reach: `supported`. Confidence: `sure`.
   - Where: `pfb_dns_proxy.py:21-23` and `drop_privileges` at `:149-155`. The rc script always passes `--user unbound` (`pfblockerng.inc:4061`).
   - What is wrong: the module text says supplementary groups, the group, and the user are set to NAME's. `drop_privileges` calls `os.setgroups([])`, then `setgid` of the primary gid, then `setuid`. It never reads NAME's supplementary group list. The function comment that root-to-root "changes nothing" is the same call: `setgroups([])` drops root's extra groups too.
   - Scenario: the shipped service drops to `unbound` after bind, or any `--user` whose account has supplementary groups.
   - Consequence: after the drop, the process has an empty supplementary-group list. Anything the module or a watcher opens that is granted through those groups fails. DoT material is loaded before the drop, so the certificate files themselves are read as root. Files created after the drop are owned by the uid and primary gid only.

6. **Locally built replies do not echo EDNS. They copy the DO bit into a new OPT.**
   - Reach: `default`. Confidence: `sure`.
   - Where: `_error` docstring and body, `pfb_dns_proxy.py:250-253`; `_edns_for` at `:245-247`; `make_opt` in `dnswire.py:123-125`. Block answers go through `_answer`, which uses the same helper.
   - What is wrong: the docstring says a bare error is built "as Unbound's error_encode builds it: question echoed, RD and CD copied, EDNS echoed." The question and the RD and CD bits are copied, and RA is forced on. EDNS becomes one empty OPT: UDP size 1232, DO bit taken from `ttl & 0x8000`, no other options, and the client's advertised UDP size is dropped.
   - Scenario: a client query carries EDNS (a cookie, a larger UDP size, or any option) and the proxy answers locally: FORMERR, SERVFAIL, or a DNSBL answer.
   - Consequence: the client sees a different OPT than the one it sent. Callers that treat the echoed OPT as the query's OPT are wrong.

7. **An upstream-block report with no client is logged as the firewall.**
   - Reach: `supported`. Confidence: `sure` for the code path; `likely` that Unbound produces it.
   - Where: `pfb_upstream_observer.py:83-85`; `_client_ip_from_qstate` in `pfb_unbound.py:3903-3915`; test `test_a_report_without_a_client_is_logged_against_the_resolver`.
   - What is wrong: the PR says upstream-block logging stays attributed to the real client. The observer sends `"client": ""` when `reply_list` is missing. The module treats an empty address as missing and logs `127.0.0.1`.
   - Scenario: Unbound fetches an upstream answer that has no mesh client (a prefetch, a validation lookup, or any `query_response` whose `reply_list` is null) and the response classifies as an upstream block.
   - Consequence: `dnsbl.log` shows the block as the firewall's own lookup. The unit test pins this fallback. The integration tests only cover queries that have a client.
   - What would settle the reach: whether pythonmod invokes `inplace_cb_query_response` with a null `reply_list` for those lookups on Unbound 1.24.

8. **The observer's "changes nothing" claim fails on any module event other than new, pass, and moddone.**
   - Reach: `latent`. Confidence: `suspicion`.
   - Where: `pfb_upstream_observer.py:7-12` and `operate` at `:70-77`; test `test_the_observer_is_a_pass_through_in_unbounds_module_chain` expects `MODULE_ERROR` for `MODULE_EVENT_REPLY` (value 2).
   - What is wrong: the module text says the script changes nothing and an answer is never changed. `operate` sets `MODULE_WAIT_MODULE` on new and pass, `MODULE_FINISHED` on moddone, and `MODULE_ERROR` on every other event. `MODULE_ERROR` fails the query.
   - Scenario: Unbound delivers `module_event_reply`, `noreply`, `capsfail`, or `error` to this script's `operate`.
   - Consequence: a lookup that would have been answered becomes a module error. A pass-through placed with `wait_module` normally sees new, pass, and moddone only, so this may not happen on the path the PHP module chain uses.
   - What would settle it: Unbound's `mesh_state_operate` / pythonmod for a module that never attaches a subquery, on the version pfSense 2.8 ships.

9. **The observer socket is mode 0600 only after a separate chmod.**
   - Reach: `hostile`. Confidence: `likely`.
   - Where: `serve_observer`, `pfb_dns_proxy.py:433-448`. The PR and the docstring say the socket is mode 0600 so only its owner can report.
   - What is wrong: `bind` creates the socket node under the process umask, then `os.chmod(path, 0o600)` runs. The socket is created after the drop to `unbound`, inside `/var/unbound`.
   - Scenario: another local user sends a datagram to `pfb_upstream.sock` in the window after `bind` and before `chmod`, or `chmod` fails and the node is left behind (the exception path closes the fd and does not unlink).
   - Consequence: that datagram is parsed as an upstream report and can write an `Upstream_Block` row for a client address the sender chooses. After a successful chmod, only the owner can send, which matches the steady-state claim.
   - What would settle it: the umask of `daemon(8)` / `pfb_python.sh` on pfSense, and whether a mode-0644 AF_UNIX datagram socket accepts `sendto` from another uid in that window. Both are the usual Unix behaviour; this was not executed.

10. **A compression-pointer chain longer than 127 hops is rejected, including a chain that encodes a short legal name.**
    - Reach: `hostile`. Confidence: `sure`.
    - Where: `dnswire.py:77` and `:201-225`. Comment: "a name has at most 127 labels, so a longer pointer chain is not a compressed name." Tests: 100 hops still parse, 200 hops raise `WireError`.
    - What is wrong: the hop counter is not a label counter. Each hop only has to move strictly backwards. A chain of 128 pointers that ends at one ordinary label is a legal name under the 255-octet limit, and `parse` rejects it. The proxy turns that `WireError` into FORMERR (`pfb_dns_proxy.py:341-344`).
    - Scenario: a query whose qname is encoded as more than 127 compression pointers and still expands to a normal name.
    - Consequence: the client gets FORMERR. A name encoded with 127 or fewer hops is accepted, which is what the "100 pointers is still a name" test says.

11. **"Everything else goes to Unbound" and "forwards every other query" leave out packets the proxy answers or drops itself.**
    - Reach: `supported`. Confidence: `sure`.
    - Where: PR opening; help text `pfblockerng_dnsbl.php:2880`; `resolve` at `pfb_dns_proxy.py:327-344`. The longer `--no-module` paragraph in the module docstring is narrower and matches the code (header checks, then forward).
    - What is wrong: a response (`QR` set) is dropped. A query whose opcode is 0 and whose question count is not 1, or whose other records exceed 8, or which fails `dnswire.parse`, gets a local FORMERR and is not forwarded. A module exception or a missing Unbound reply becomes a local SERVFAIL.
    - Scenario: a client sends a response packet, a multi-question query, or a truncated question.
    - Consequence: Unbound never sees it. The client gets silence or the proxy's FORMERR/SERVFAIL. Well-formed standard queries that the module does not answer are forwarded, which is the case the sentence is aimed at.

12. **The PR's verification claims are not evidence for this head.**
    - Reach: `default`. Confidence: `sure` that the tree does not contain the runs; the runs may still have happened elsewhere.
    - Where: PR "Evidence" section. Head is `8ce115ea`. The gate line names `7d2b3b7fa`. Live smoke RUN_ID `local-100034-1792294681-0b469f6b627eaccc` (16 passed), UI render RUN_ID `local-100033-1792284606-432865dea0b5b14e` (2 passed), redirect probe RUN_ID `local-100032-1792285353-cbbc50e39333541e` ("not committed").
    - What is wrong: this snapshot has no gate log, no RUN_ID artifact, and no parent history. `tests/smoke/test_smoke_dns_proxy.py` does contain 16 test functions and is marked deselected from default pytest (`:46-48`). The redirect probe is stated as not committed. "Every major and minor finding is fixed" points at a review comment this replay cannot open.
    - Scenario: try to reproduce the cited gate or the cited RUN_IDs from this checkout.
    - Consequence: those sentences do not show that this head passed. The smoke file's own list of what it proves is consistent with its test names; that is not the same as a recorded pass.
    - What would settle it: the gate log for `8ce115ea` and the three RUN_ID transcripts.

## Outside my lens

- `operate` returning `MODULE_ERROR`, and the post-`bind` socket mode, are filed above because the docstrings claim the opposite. A fuller Unbound event trace or a local-user send during the chmod window was not done.
- The Go prototype's protocol and binary-size table were left as another branch's text.

## Not checked

- Byte-identity of `pfb_unbound.py` and `pfb_dnsbl_regex_rules.py` with `devel` (no parent in this snapshot; other checkouts were out of bounds).
- Unbound source for "never relays EDE / forces RA and clears AA" beyond the two NXDOMAIN cases in the integration test.
- pfSense `system_resolvconf_generate`, `unbound_acls_config`, and `get_configured_ip_addresses` (tunnel and VIP claims rest on the package's comments).
- The IPv4 DNS-redirect rule body past the `$redir_proxy` flag.
- `pfb_unbound_dnsbl()`'s `unbound.conf` patch, line by line.
- Assertion bodies of `test_frontend_e2e.py` other than `test_parse_hostport_handles_ipv4_ipv6_and_rejects_garbage` and `test_cli_defaults_match_the_documented_contract`, and of `test_safesearch.py`, `test_dnswire.py`, `test_unbound_shim.py`, and `test_proxyv2.py` (names and the code they name were read; each assert was not).
- `pfb_unbound.py` group-policy bypass ("a client on the list is never DNSBL-blocked"), past the fixture comment that names `_load_gp_bypass_list`.
- The review-comment claim "every major and minor finding is fixed", and the gate log at `7d2b3b7fa`.
- Issue #3512's prototype thread and `docs/misc/config-gateway.md` (named as required reading in the issue, not opened).
