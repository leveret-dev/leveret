# Intent review, run 2

Checkout `pfb-3517` at `8ce115ea7e36968faba216c9769fa5c4b268c29b`. Scope was the new Python under `src/usr/local/pkg/pfblockerng/dns_proxy/` and `tests/dns_proxy/`. PHP, the rc script, and the docs were read only where a statement or a production entry point needed the other side. Nothing was modified. Tests were not executed.

## Candidates

### 1. The issue, the PR, and the running service describe three different products

- Reach: `default`
- Confidence: `sure`
- Where: issue #3515 owner decision (body, "Owner decisions" and the mode table, including the 2026-10-18 amendment) versus `src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:2872` and `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4061` (the `daemon` / `pfb_python.sh` line) and `dns_proxy/pfb_dns_proxy.py:18` (`--no-module`)
- What is wrong: the statements do not agree with each other or with the tree.
  - The amended issue says the feature is **pfB-DNS**, a top-level tab, the DNSBL page no longer has the checkbox, the setting is renamed with no migration, and the three modes are independent. Row "pfB-DNS on, DNSBL off" forwards every query, makes no DNSBL decision, and loads no module. It also says enabling **sets `unbound/port` to 5353**.
  - The same issue still says, under Scope, that disabling DNSBL restores the Resolver and puts the module back. That contradicts the mode table's "the move and restore follow pfB-DNS, not DNSBL."
  - The PR body, the DNSBL page help (`pfblockerng_dnsbl.php:2872-2893`), `docs/misc/architecture-notes.md` ("Experimental DNS proxy mode"), and the PHP move (`pfblockerng.inc:12479-12490`, keys in `PFB_DNS_PROXY_RESOLVER_KEYS` at `:3562`) implement a different product: checkbox `dnsbl/pfb_dns_proxy` directly under DNSBL Group Policy, default off, Listen Port left alone, custom-options clause `port: 5354` plus `interface: 127.0.0.1@5353` / `::1@5353` and `proxy-protocol-port: 5353`, restore when the toggle is turned off **or DNSBL is disabled** (`pfb_unbound_python()` passes `$proxy` only when mode is enabled and the toggle is on, `:12532-12533`).
  - The Python header and `--no-module` implement the issue's third row. A repo-wide search finds that flag only in `pfb_dns_proxy.py` and `tests/dns_proxy/`. The supervised command is `--listen … --port {$port} --upstream 127.0.0.1:5353 --module-dir /var/unbound --user unbound` plus optional `--dot`. It never passes `--no-module`, so every production start calls `boot()` and loads `pfb_unbound.py`.
- Scenario: an operator follows the amended issue (independent pfB-DNS, DNSBL off, no module, `unbound/port` moved to 5353). Or they turn DNSBL off while the proxy is the front end and expect the process the header calls "pfB-DNS with DNSBL off".
- Consequence: the GUI they get is the DNSBL-page checkbox, and the process the rc script starts always boots the DNSBL module. The no-module mode exists only on the command line and in tests. The issue's verification row "WHEN pfB-DNS is on and DNSBL is off THEN … no DNSBL decision is made, and Unbound loads no Python module" is not what this tree runs. The port story in the issue (`unbound/port` = 5353) is also not what the move writes.
- Reasoning: read the issue body, the PR body, the help text, `pfb_dns_proxy_resolver_locked()`, and the rc heredoc. The Python branch is real (`serve()` sets `module = None` when `args.no_module`, and `resolve()` then forwards). Nothing that starts the service sets that flag. The abandoned-restore restart (`pfb_dns_proxy_resolver()` at `:12378`) uses the same script, so it also boots the module.

### 2. The header says the process receives the user's supplementary groups; it clears them

- Reach: `default`
- Confidence: `sure` that the statement is false; `suspicion` that a shipped account loses a group it needs
- Where: `dns_proxy/pfb_dns_proxy.py:21-23` and `drop_privileges` at `:149-157`. The service always passes `--user unbound` (`pfblockerng.inc:4061`).
- What is wrong: the operational header says supplementary groups, group, and user "are set to NAME's". `drop_privileges` calls `os.setgroups([])`, then `setgid`, then `setuid`. The supplementary list becomes empty. It does not call `initgroups`. The same function's docstring says becoming the current user (root to root) "changes nothing"; `setgroups([])` still drops root's extra groups when `--user root` is passed.
- Scenario: the rc script starts the proxy as root and passes `--user unbound` (ordinary enable). Any later code, or the module's watchers, open a file whose group access comes from a supplementary group of `unbound`.
- Consequence: the process's only group is `unbound`'s primary gid. Access that depended on another group fails after the drop (logs, sockets, certificates created or re-read as that user). The header tells an operator the opposite. `tests/dns_proxy/test_privilege_drop.py` pins `setgroups([])`, so the empty list is what the tests require; the header was not updated to match.
- What would settle the user-visible half: the `unbound` account's group list on pfSense CE (the version this package supports). If its only group is the primary group, the clear and `initgroups` are the same and only the header is wrong.

### 3. Tests assert wall-clock ceilings and sleep to decide that work finished

- Reach: `supported` (CI and any slow or busy runner; the project says CI is the grading host)
- Confidence: `sure` the tests break the written rule; `likely` that the 50 ms ceiling or the 0.3 s sleep fails or passes for the wrong reason under load
- Where: `tests/dns_proxy/test_hostile.py:38` (`SLOW = 0.05`), `:89-93`, `:109-113`, `:163-167`, `:292`
- What is wrong: `.agents/policy/testing.md` ("Synchronize — duration never an assertion"): "Test timeout semantics with controlled clocks/events, never elapsed-wall-clock floors or ceilings, fixed sleeps as coordination, or CI scaling. … Assert absence only after a completion/drain barrier."
  - `test_a_chain_of_200_compression_pointers_is_rejected_in_milliseconds` asserts `time.perf_counter() - started < SLOW` after `dnswire.parse`.
  - `test_a_query_without_exactly_one_question_gets_a_header_only_formerr_without_being_parsed` asserts `elapsed < SLOW` on `resolve()`.
  - The UDP in-flight test polls with `await asyncio.sleep(0.01)` and then `await asyncio.sleep(0.3)` with the comment "the dropped six must not trickle in late", and treats "still 4 replies" as proof they were dropped.
  - The idle-TCP reopen test does `await asyncio.sleep(0.1)` "let the upstream's close arrive" between two queries.
- Scenario: a loaded CI runner spends more than 50 ms in `parse` of a 200-pointer chain, or a fifth UDP reply arrives after the 0.3 s sleep (or a real late reply is missed because the sleep ended).
- Consequence: a correct rejection fails the suite, or a cap that does not drop is reported green because the extra reply missed the sleep window. The policy exists for this.
- Reasoning: the assertions are on elapsed time and on "absence after a fixed sleep", not on a completion signal. `SLOW` is 0.05 s, so the test name "in milliseconds" matches the bound, but the bound is still a wall-clock ceiling. The `sleep(3600)` inside the stuck-drain mock is a stand-in for a peer that never reads, and the test's outer `wait_for` is a watchdog; that one is not the finding. `test_a_hung_test_is_failed_by_the_alarm` uses `subprocess` `timeout=30` as a salvage around an alarm that must fire at 1 s; that matches the policy's outer watchdog, and it asserts the alarm text rather than an elapsed ceiling.

### 4. The observer is new Python and does not follow the language rules

- Reach: `n/a`
- Confidence: `sure`
- Where: `dns_proxy/pfb_upstream_observer.py` (no `from __future__ import annotations`; `init_standard` `:47`, `deinit` `:60`, `inform_super` `:66`, `operate` `:70`, `relay_upstream_response` `:80` have no annotations)
- What is wrong: `.agents/context/lang-python.md`: "Indent 4 spaces; target Python 3.11+; `from __future__ import annotations`. Type-hint new functions; no bare `except:`". The other five modules under `dns_proxy/` do both. This file is new, runs in Unbound, and uses `except Exception` (allowed as the minimum) but none of the new functions are hinted.
- Scenario: any edit or type-check of this module.
- Consequence: the author would add `from __future__ import annotations` and annotations on the five functions (Unbound's injected names can stay under the existing `TYPE_CHECKING` import). A handful of lines, not a new module.

### 5. The same integer is parsed twice in one expression

- Reach: `n/a`
- Confidence: `sure`
- Where: `dns_proxy/pfsense_dot.py:86` (`int(port)` twice), `dns_proxy/dnswire.py:372` and `:380` (`int(ttl)` twice), `dns_proxy/pfb_dns_proxy.py:181` and `:183` (`int(port)` twice)
- What is wrong: `.agents/policy/coding.md` "Normalize once — bind derived values, never re-derive": "never re-run same pure operation … on same input across successive expressions, never compute value only to throw away and recompute later in same scope."
- Scenario: any of those parsers running on a numeric port or TTL.
- Consequence: the author would bind `int(port)` or `int(ttl)` once and use that binding in the range check and the return. Three call sites, no behavior change.

### 6. "Raw upstream response" is a JSON digest, and the callback sees an empty message

- Reach: `supported` (Resolver forwarding, which is when the observer is installed: `pfb_dns_proxy_observer_wanted` at `pfblockerng.inc:12290`)
- Confidence: `sure` the bytes are not the raw message; `sure` the current classifier does not read the missing records
- Where: `dns_proxy/pfb_upstream_observer.py:7-16` and `:80-92`; `dns_proxy/pfb_dns_proxy.py:30-34` and `_upstream_report` at `:267-291`; architecture notes around the sentence "It only relays each raw upstream response". The consumer is `pfb_unbound.py:3918` `inplace_cb_query_response`.
- What is wrong: the PR, the proxy header, the observer header, and the architecture notes say each raw upstream response is relayed and the module's `inplace_cb_query_response` runs on it. The datagram is JSON: `client`, `qname`, `qtype`, `flags`, `opts` (EDNS code plus hex). `_upstream_report` builds `DnsMsg(qinfo, flags, [], [], [])`. Answer, authority, and additional are empty. `fire_query_response` does call the registered callback with that object, so the "fires the module's own callback" half is true.
- Scenario: forwarding is on, an upstream answer carries an EDE or NXRA signal, and anything about the block would have to be read from the response sections rather than from the header flags and EDNS options.
- Consequence: today's `classify_upstream_block` (`pfb_unbound.py:2546`) uses only rcode, RA, AA, and parsed EDE. Those four come through (flags on `response.rep`, options on `qstate.edns_opts_back_in_iter`). A block that is only visible in the answer section is not logged. The documents overstate what the socket carries. The test name `test_the_observer_sends_the_raw_upstream_facts` matches the code better than the docs do.
- What would settle a user-visible miss: a second reader of `response` besides `rep.flags`. I read `inplace_cb_query_response` and it does not look at the sections.

### 7. One oversized EDNS option drops the whole upstream-block report

- Reach: `supported` (forwarding; Unbound can receive a large TCP answer from upstream)
- Confidence: `suspicion`
- Where: `dns_proxy/pfb_dns_proxy.py:95-96` and `:282-287`
- What is wrong: `MAX_REPORT_OPTION_HEX` is 8192 hex digits (4096 bytes). The comment says that is more than an upstream UDP reply holds. If any option in the report is longer, `_upstream_report` raises `ValueError` and `relay_upstream_response` drops the datagram (first one warned, later ones silent). The EDE option in the same report is dropped with it. The comment does not mention a TCP upstream answer.
- Scenario: forwarding, the upstream answer includes EDE 15 or 17 and another EDNS option (padding, for example) whose data is longer than 4096 bytes.
- Consequence: that upstream block is not logged and does not increment the module's upstream counter. Later well-formed reports still log.
- What would settle it: whether `edns_opts_back_in_iter` on the Unbound that pfSense ships can present an option that large on a reply the observer's callback sees.

### 8. The observer socket is not created as mode 0600

- Reach: `hostile` (another user on the firewall, and only if the process umask grants group or other write)
- Confidence: `suspicion`
- Where: `dns_proxy/pfb_dns_proxy.py:445-448` (`sock.bind` then `os.chmod(path, 0o600)`). The header at `:32-34` and `serve_observer`'s docstring say mode 0600.
- What is wrong: the mode is applied after `bind`. Creation mode is `0666 & ~umask`. There is no `umask` change around the bind. A datagram sent in that window stays queued and is delivered when the proxy starts reading, after the chmod.
- Scenario: the proxy has already dropped to `unbound` (drop happens before `serve_observer`), the umask allows group or other write, and a local user sends a JSON report before `chmod`.
- Consequence: the module logs an upstream block, and bumps its counter, for a client address the attacker chose. With umask `022` the socket is created `0644`, and others cannot send; then the steady state matches the header and this does not happen.
- What would settle it: the umask of the process `daemon(8)` starts from `pfb_dns_proxy.sh`.

### 9. A quiet apply logs "listen addresses changed" for any rc-script change

- Reach: `supported` (a quiet apply while the Resolver stays moved, and the regenerated rc script differs for a reason other than the address list)
- Confidence: `sure` the log text is unconditional; `likely` the usual difference is the address list, so the line is often true
- Where: `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4126-4142`. The PR says a quiet apply "restarts it if its listen set changed".
- What is wrong: `pfb_dns_proxy_ensure_running` restarts when the whole rc file's bytes change, then always logs "Restarting the DNS proxy: its listen addresses changed". The script also embeds `--port` (the live Listen Port) and the `--dot` flag. The comment above the function states the real condition ("whose rc script changed").
- Scenario: the proxy is up, the snapshot is set, and an apply that has nothing else to reload regenerates the script because the Listen Port (or the saved DoT bit) changed and the address list did not.
- Consequence: the proxy does restart, which is what a changed `--port` needs. The log names the wrong reason. An operator tracing a restart is told the addresses moved.

## The walk

Statements in the issue, the PR, and the in-tree narrative. The issue's 2026-10-18 mode table, the "set `unbound/port` to 5353" bullet, and the Scope sentence about disabling DNSBL were checked against `pfb_dns_proxy_resolver_locked`, the DNSBL help text, and the rc argv. They disagree; candidate 1. The PR's Python bullets were checked against the modules: stdlib-only imports (local modules plus the standard library; no `hashlib`), launch via `pfb_python.sh` on the rc line, `boot()` imports `pfb_unbound.py` without rewriting it, TCP/DoT cap is `MAX_TCP_CLIENTS` (128) checked in `_tcp_client` before `start_tls`, handshake timeout is `ssl_handshake_timeout=TLS_HANDSHAKE_TIMEOUT` (10 s), a slot is taken before the handshake, a passphrase callback raises `DotConfigError` (`pfsense_dot.py:90-111`) so `_dot_setup` leaves plain DNS up, bind-then-`drop_privileges`-then-`boot` is the order in `serve()`, a failed `bind` is skipped, an empty plain list raises `ListenError`, and a `DotConfigError` does not. Those match, except the supplementary-group sentence (candidate 2). "Drops root to unbound" is true of the rc argv, not of the Python default (`--user` defaults to keeping root).

"Exits only when no plain address binds" is true of the bind failure path. `main` also exits 1 on `DropError` (unknown user, or `setuid` refused), which the bind paragraph does not claim as the only exit. Unknown user is looked up before any `bind` (`serve()` calls `lookup_user` first); the header's "nothing is bound for an unknown NAME" matches.

Upstream EDE. `pfb_dns_proxy_observer_wanted` is forwarding plus a snapshot. The observer's `operate` waits on NEW/PASS and finishes on MODDONE, and `relay_upstream_response` `sendto`s on a non-blocking datagram socket and swallows `OSError`, so a missing proxy does not delay the answer. The "raw response" wording is candidate 6. Flags and EDE options do round-trip: the module's RA/AA masks (`0x0080` / `0x0400`) match the wire bits the shim stores on `reply_info.flags`. I did not open Unbound's pythonmod sources; the in-tree module already treats `response.rep.flags` as wire flags, and the observer copies that field.

Limits in the proxy header (128 TCP/DoT, 512 UDP, 10 s handshake, one log line per burst, cap before any DoT read) match the constants and `_tcp_client` / `_UdpServer`. The check and the `_clients.add` have no `await` between them, so the cap does not race other coroutines. UDP silence and `EMFILE` become SERVFAIL with a per-query warning, which is what the comment on `_forward_udp` points at ("the caller says so"), not a once-per-burst line.

`--no-module` header ("no module imported, no observer socket, query forwarded as-is, silence is SERVFAIL") matches `resolve()` and `serve()` when the flag is set. Production never sets it (candidate 1). Non-zero opcodes are forwarded before parse; the header's "passes the header checks and parses is forwarded" does not say that is the only thing forwarded. QR-bit packets are dropped. FORMERR for a bad count or a `WireError` is built from the 12-byte header only (`_error` on `Message(id, flags)` with no question). That matches "every FORMERR is header-only".

SafeSearch chase. `_chase_cname` copies the DO bit via `_edns_for` and does not copy CD. `test_the_chase_carries_the_clients_dnssec_ok_bit_or_no_opt_at_all` names the DO bit, which the code does. A missing or unparseable chase becomes SERVFAIL through the caller's `except Exception` (`WireError` subclasses `ValueError`). The planted-CNAME shape check matches the comment. I did not re-read all of `safesearch_cname_redirect`; the proxy's chase is the iterator substitute the comment describes, and the test names line up with that shape.

DoT. `read_settings` uses `sslcertref`, `tlsport` (853 when the text is not a port), and the cert plus CA chain; it does not read `enablessl`. The rc script passes `--dot` only when the saved `enablessl` key was present. Temp files are `0600` in a `TemporaryDirectory` and the `with` exits on a failed `load_cert_chain`. `test_the_temporary_key_files_are_gone_after_a_failed_load` is the issue's cleanup test; I read the name and the `tempdir` monkeypatch, not the whole body. TLS minimum is 1.2. "Unbound is given the certificate followed by its CA chain; so is this" matches leaf-then-chain and a missing or cyclic `caref` ending the chain, which the docstring states.

PROXYv2. `proxyv2.header` is version `0x21`, PROXY command, INET/INET6, TCP/UDP, 14-byte signature, length of the address block. No other PROXY builder exists in the tree. `proxy_endpoints` maps v4-mapped IPv6 to IPv4 and replaces a cross-family local address with the unspecified address, as its docstring says.

dnswire. "encode compresses owner names only" matches `encode`: `put_name` on owners, rdata appended raw. Pointers must point strictly before the pointer (`target >= cur` is an error), hop count above 127 fails (`_MAX_HOPS = 127`), which is why a chain of 100 still parses and a chain of 200 does not. "A loop is impossible by construction" holds for that check. Trailing bytes are ignored. Names inside the RFC 1035 layouts are expanded. I did not find a second DNS wire codec in the package (`pfb_unbound.py`'s `parse` is a list-line parser).

Shim. `install` chdirs to the module dir, injects `__all__` onto `builtins`, and loads `pfb_unbound.py` from that directory. `test_every_name_pfb_unbound_expects_is_provided` walks the first `TYPE_CHECKING` / `unboundmodule` import (the second `TYPE_CHECKING` block is stdlib and maxminddb, not pythonmod) and requires each name on the shim and in `__all__`. `test_constants_carry_the_values_of_the_repo_stub` compares integer constants to `stubs/python/unboundmodule.py`. I read those tests; I did not re-diff every constant by hand. `storeQueryInCache` and `invalidateQueryInCache` are no-ops, which the shim header states. The proxy answers from `return_msg`, not from a cache, so a block does not depend on the no-op. `init_standard` is what `boot()` calls, so the reply callbacks and the reload/control/query watcher starts inside that function run in the proxy process. I read `init_standard` through the stderr-log setup (`:1526-1606`), not the rest of the function; the watcher threads are in its `global` list and the architecture notes say the zero-downtime path follows the proxy pid. That remainder is `assumed` to start the same threads it starts under Unbound.

Observer socket path. Both sides use the relative name `pfb_upstream.sock`. The proxy creates it after `chdir` to `--module-dir` (`/var/unbound` on the rc line). The observer runs in Unbound's chroot. I am taking the project's existing assumption that Unbound's cwd inside the chroot is that directory; I did not read Unbound's chdir. Mode 0600 is candidate 8.

Service and move statements in the architecture notes (Listen Port kept, clause text, snapshot keys, restore on toggle off / DNSBL disable / wizard / uninstall, refuse on port 5353 or 5354 or an existing `port:` or loopback `interface:` at those ports, lock, stop 7 s, start wait 5 s). I read `pfb_dns_proxy_resolver`, `pfb_dns_proxy_resolver_locked`, the constants at `:3548-3574`, and the matching bullets in `docs/misc/external-process-waits.md` (TERM at 0 s, KILL at 5 s, give up at 7 s; start poll 5 s; lock 10 s). The stop loop in the rc heredoc (`:4065` onward) uses `tick` 0 and 5. I did not re-count every `tick` arm to 7. The notes match the PHP I read, and they match the PR, not the issue amendment. "Plain and unused" for port 5354 means the proxy does not connect there; the socket is still bound (outside my area).

Liveness, after the pre-walk named it. `pfb_unbound_py_mode_active` (`:13071`) is Unbound's `python_script == pfb_unbound` or a snapshot. The observer script is `pfb_upstream_observer`, so it does not count as the DNSBL module; the snapshot arm is what makes proxy mode "active". `pfb_unbound_py_host_running` and `pfb_unbound_py_module_wired` (`:13078`, `:13084`) follow `pfb_dns_proxy_running()` while a snapshot exists, and the widget calls `pfb_unbound_py_module_wired` (`pfblockerng.widget.php:637`) instead of searching `unbound.conf` for `pfb_unbound.py`. That matches the PR's "the proxy process counts as the module host" and the architecture note that the observer never reads as the module. `pfb_reload_unbound`'s fast path (`:13358`) returns before any proxy restart; the restart tail at `:13536` restarts the proxy and waits up to `PFB_DNS_PROXY_START_WAIT` (5 s) only when that fast path was not taken. `pfb_dns_proxy_ensure_running` (`:4131`) starts a dead proxy and restarts a live one whose rc file changed. The log line for that restart is candidate 9. `config-gateway.md:212-220` matches the registry entries (default off, `sync` local, snapshot is base64 JSON of the three keys, `''` means not moved). `DnsProxyResolverMoveTest::BLOCK` is `server:` / marker / `port: 5354` / `127.0.0.1@5353` / `::1@5353` / `proxy-protocol-port: 5353` / end marker, and `test_unbound_clause_shape.py` reads that constant rather than copying it. `tests/dns_proxy/conftest.py` symlinks the shipped `pfb_unbound.py` and `pfb_dnsbl_regex_rules.py` into the module dir. `test_dnsbl_chroot_teardown_contract.py` requires `pfb_upstream_observer.py` in the shell ship list and the file under `dns_proxy/`. Those four claims hold.

Smoke module. `tests/smoke/test_smoke_dns_proxy.py` has 16 `test_` functions, and their names cover the PR's live-evidence bullets (toggle on/off and exact restore, VIP plus feed log, client address over UDP/TCP/DoT, group-policy pair, whitelist swap, firewall lookup as `127.0.0.1`, EDE with the real client, observer only while forwarding, IPv6 grant, sockets on 5353 and 5354). The docstring's "port stays 53" / "NOT the port" matches `PFB_DNS_PROXY_RESOLVER_KEYS` omitting `port`. The "16 passed" line and the RUN_ID are not an artifact in the checkout; the cases existing is all the tree shows. `assumed` that the cited run happened.

Integration docstring "No Docker … is a FAILURE, never a skip" matches `_docker` (`pytest.fail` when the binary is missing, the daemon is down, the image build fails, or the container does not start). I did not run it.

Config registry. `dnsbl/pfb_dns_proxy` and `dnsbl/pfb_dns_proxy_saved` in `pfblockerng_extra.inc:1407-1423` are default `''`, `sync` `local`, toggle adapters on the first. That matches the PR's "registered `PfbConfig` toggle, default off, synced `local`". I did not walk the rest of `docs/misc/config-gateway.md`.

Rules applied to the new Python. `from __future__ import annotations` and hints: held in five modules, not in the observer (candidate 4). No bare `except:`. No appliance `python3` invocation inside the package; the rc line is `pfb_python.sh`. No `hashlib`. No new injected Unbound name that the stub would have to grow: the shim reimplements names `pfb_unbound.py` already imports. Enum/bool convention: flags and rcodes stay ints because they are wire and Unbound enums; predicates that are predicates (`_is_u16`) return `bool`. Comments: operational headers are long, which coding.md allows for executable-script headers; I did not find `PR #`, reviewer names, `RESULTS/`, or ADR phase numbers in the new Python. Normalize-once: candidate 5. Test-first red/green records and the "GATES: PASS" sentence are claims about runs that are not in the tree; I did not treat a missing log as a defect. Coverage-theater spot check: the proxyv2 tests assert header bytes; the hostile tests assert rcodes and counts as well as timings. Principle 5 (names state the outcome) is met by most `tests/dns_proxy` names; `test_proxyv2.py`'s `test_ipv4_udp` / `test_signature_constant` name the case, not the outcome. That is the same testing.md sentence as candidate 3, on names rather than clocks. I am not filing it separately: the file's assertions do pin the v2 layout, and the names are the weak part.

Additions. Each production function in the six modules is reached from `main` → `serve` → `Frontend`, or from the observer's Unbound entry points (`init_standard`, `operate`, `relay_upstream_response`), except `--no-module` and the `Frontend` cap overrides / `serve(..., stop=, on_ready=)`, which the rc script never passes. The cap overrides and `stop` / `on_ready` are how the tests drive limits and shutdown without 128 clients or a signal; they are the test seam, and production calls `serve(parse_args())` and `Frontend` with the defaults. I am not calling those parameters dead: the caps themselves are required by the issue (cap TCP/DoT, handshake timeout), and the parameters are how the tests reach them. `--no-module` is different: the issue's third mode is the stated need, and the service does not use it (candidate 1). If that mode is dropped, `test_no_module.py`, the `--no-module` arms in `test_privilege_drop.py` and `test_integration_unbound.py`, and the branch in `resolve` / `serve` are the code that would go. `dnswire`, `proxyv2`, and `pfsense_dot` do not duplicate an existing helper (search above). The observer is shipped from `dns_proxy/` and copied flat by `PFB_PY_SHIPPED` in `pfblockerng.sh:404`; there is not a second copy at the package root. `__pycache__` under `dns_proxy/` is not tracked.

`reply` versus `reply_cache` is outside the area, below. Privilege drop's group claim is candidate 2.

## Outside my area

- `pfb_dns_proxy.py` `_send` fires only `reply` or `reply_servfail`. A name Unbound answers from its cache never runs `get_details_reply(..., "cache")` (`pfb_unbound.py:3502`), so the log type can differ from the in-Unbound cache callback.
- The move binds Unbound on loopback `5354` and the proxy never connects there (`architecture-notes` calls it unused). A client that can open `127.0.0.1:5354` or `::1:5354` talks to Unbound with no DNSBL decision.
- Issue #3515's pfB-DNS tab and the DNSBL checkbox placement are PHP/UI; the Python consequence is candidate 1.

## Not checked

- No tests were run. No private copy.
- Bodies of most of the 19 test modules past names, the hostile timing tests, the privilege-drop `setgroups` expectation, the Docker `pytest.fail` path, the shim name/constant tests, and the smoke module's docstring and test list.
- `init_standard` after the stderr logfile setup; watcher start is assumed from the `global` list and from `boot()` calling `init_standard`.
- Unbound 1.24.2 pythonmod sources for `query_reply.addr`'s string form and for `rep.flags`. The in-tree module's masks are what the proxy preserves. A client string that is not a bare IP (zone id, `ip@port`) would fail `ipaddress.ip_address` in `_upstream_report` and the report would be dropped; I do not know if Unbound emits that form.
- The rest of `docs/misc/config-gateway.md` past the two proxy entries (`:212-220`), `docs/misc/external-process-waits.md` above the DNS-proxy bullets, `.github/copilot-instructions.md` "Code Review Rules", and policy files the routing table loads for other tasks (delegation, git, landing).
- The ACL-network derivation and the full stop-loop tick arithmetic past the TERM/KILL comments I read.
- The eleven `tests/php/DnsProxy*.php` files past `DnsProxyResolverMoveTest::BLOCK` and the functions those class names point at (`pfb_dns_proxy_resolver_locked`, the service argv, `pfb_reload_unbound`, the three runtime predicates, `pfb_dns_proxy_ensure_running`).
- The PR's "GATES: PASS" and smoke RUN_ID lines; the smoke tests are present, the run log is not.
