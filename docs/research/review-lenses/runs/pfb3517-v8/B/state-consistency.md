# Focused review: lens `state-consistency`, run B

Target: pfBlockerNG/pfBlockerNG#3517, head `8ce115ea`, Python part (`src/usr/local/pkg/pfblockerng/dns_proxy/`, `tests/dns_proxy/`).
Order worked: tests in reverse path order, then product code in reverse path order.
Pre-walk subagent ran and its list was used as a cross-check (it added nothing my own search had not reached; items 2, 6, 9 match candidates C5, C6, C4).
One probe was run in a private copy (deleted afterwards); it confirmed C1.

Paths below are relative to the checkout. `proxy` = `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py`, `module` = `src/usr/local/pkg/pfblockerng/pfb_unbound.py`, `inc` = `src/usr/local/pkg/pfblockerng/pfblockerng.inc`.

## 1. Candidates

### C1. A SERVFAIL that Unbound returns is counted twice and logged twice
- Reach: default. Confidence: sure (reproduced).
- Where: `proxy:368-373` and `proxy:411-413`; module side `module:7691-7693`, `module:3877-3888`, `module:3519-3521`.
- What is wrong: when Unbound answers SERVFAIL, the proxy stores it as `return_msg` plus `return_rcode = 2` and runs the module's MODDONE pass. That pass calls `get_details_reply("reply", ...)` with the client address, which increments the total-queries counter and writes a `dns_reply.log` row. `_send` then sees rcode 2 and fires `reply_servfail`, whose callback calls `get_details_reply("servfail", ...)`: a second increment and a second row. Every other outcome fires `reply`, which the module turns into `reply-x` and drops, so only SERVFAIL doubles.
- Scenario: any client query for which Unbound returns SERVFAIL (upstream down, DNSSEC bogus, unreachable authoritative).
- Probe output for one query: rows `...,reply,A,A,0,allowed.example,192.0.2.10,ServFail,unk` and `...,servfail,A,A,0,allowed.example,192.0.2.10,ServFail,unk`; counter tasks `[('resolver',), ('resolver',)]`.
- Consequence: the Resolver total-queries counter (the denominator of the DNSBL block percentage on the dashboard) over-counts by one per SERVFAIL, and the DNS reply log and the Reports built on it show each failed query twice. An outage inflates both sharply.
- Reasoning: inside Unbound a failed resolution reaches MODDONE with `return_msg` NULL, so the module logs it against 127.0.0.1 as `resolver` and does not count it; only the servfail callback counts. The proxy hands MODDONE a non-NULL message for the same event. The proxy's own SERVFAIL paths (silence, unparseable reply, module error) skip MODDONE and count once. No test asserts the row count for a relayed SERVFAIL (`test_frontend_e2e.py:236` does for REFUSED only).

### C2. A listen address that cannot be bound at start is never retried, and the next apply does not restart the proxy for it
- Reach: supported. Confidence: likely.
- Where: `proxy:230-239` (`bind_all` skips with one warning), `proxy:729-733`; other side `inc:4131-4144` (`pfb_dns_proxy_ensure_running` restarts only when the rc text changed) and `inc:3977-3981`.
- What is wrong: the set of sockets the proxy serves is a copy of "the addresses of this box", taken once. An address missing at start is skipped for the life of the process. The only mechanism that refreshes the copy compares the generated rc script before and after; when the address comes back the rc text is identical, so nothing restarts.
- Scenario: the box boots and the rc script starts the proxy before an interface has its address (VPN interface, PPPoE or DHCP interface, an IPv6 address still tentative, a VIP on an interface that comes up later). The proxy logs `cannot listen on ...` and serves the rest. The address appears seconds later. Later applies see an unchanged rc script and a running proxy.
- Consequence: clients behind that interface get no DNS until someone restarts the service by hand or a full reload restarts it. With the module inside Unbound, pfSense restarts Unbound on interface events, so this is new behaviour.
- Reasoning: `test_listen_errors.py` pins the skip and says a gone address "must not take DNS down"; nothing covers an address that arrives. Not confirmed on a pfSense box: boot ordering of the rc script against interface bring-up.

### C3. Addresses added or changed after the last apply are not served (documented shortcut)
- Reach: supported. Confidence: sure for the mechanism.
- Where: `inc:3978-3980` (comment marks it a shortcut), `inc:4037-4039`, `proxy:725`.
- What is wrong: same holder as C2, different change to the source. A new address on an interface (DHCP renewal with a new lease, a VIP added, an interface enabled) reaches the proxy only at the next pfBlockerNG apply.
- Consequence: DNS is not answered on the new address until the next apply or cron run. Unbound with `interface-automatic` or a pfSense-driven restart would follow the change.
- Reasoning: filed because the lens asks for every way the source changes; the author knows this one.

### C4. The DoT certificate, key and port are read once at start and never refreshed
- Reach: supported. Confidence: likely.
- Where: `pfsense_dot.py:62-87`, `pfsense_dot.py:97-114`, `proxy:696-704`, `proxy:724`; `inc:4040` (the `--dot` flag itself comes from the saved snapshot).
- What is wrong: the TLS context is a copy of `config.xml` (`unbound/sslcertref`, the referenced `<cert>`, its CA chain, `unbound/tlsport`). Sources of change: certificate renewal in place (same refid, new PEM, the ACME package does this), the operator picking another certificate, a changed TLS port, an edited CA. No path tells the running proxy. The apply path restarts it only when the rc text changes, and none of these change the rc text.
- Scenario: the Resolver certificate is renewed by ACME. Unbound would be restarted by the ACME action or by the Resolver page save; the proxy keeps the old context.
- Consequence: DoT clients are served the old certificate until the proxy happens to restart, then fail validation once it expires. A changed TLS port is not listened on while the old one still is.
- Reasoning: a full reload (`inc:13538-13543`) or a crash respawn does re-read it, so the result depends on unrelated history. What would settle it: whether any pfSense or ACME hook reaches `pfb_dns_proxy_restart()`; I found none in `src/`.

### C5. The overload flags clear only at zero, so after the first burst a busy proxy never reports another
- Reach: default. Confidence: likely.
- Where: `proxy:552-554` (`tcp_overloaded`), `proxy:586-588` (`udp_overloaded`), `proxy:508-512`, `proxy:567-571`.
- What is wrong: each flag means "an overload has been reported and is still going on". It is cleared only when the count of clients, or of UDP queries in flight, reaches exactly zero, not when it falls below the cap.
- Scenario: a network with a few long-lived DoT or TCP clients (phones with Private DNS keep connections open and reconnect), or steady UDP traffic. One burst hits the cap and is logged. Load falls back to normal but not to zero. Hours later a second burst drops queries.
- Consequence: the second and later bursts drop client queries or connections with no log line; the operator sees one old warning and no sign that drops continue.
- Reasoning: `test_connection_limits.py:221-242` pins "logged again after the clients drained" with a drain to zero only. The mechanism reacts to a narrower event than the one that matters.

### C6. `stop()` unlinks the observer socket path without checking that the file is still its own
- Reach: latent. Confidence: likely.
- Where: `proxy:494-499`; the replace side is `proxy:437-447`.
- What is wrong: a starting proxy unlinks any socket at `pfb_upstream.sock` and binds its own. A stopping proxy unlinks whatever is at that path. If a second instance started while the first was alive, the first one's stop deletes the second one's socket file. The second keeps a bound, unreachable socket.
- Scenario: two instances share a module dir with different or partly failing listen addresses (the start succeeds when at least one address binds). The rc script's `rc_stop || return 1` prevents this in the supported flow; a manual start or a supervisor respawn racing a slow stop does not go through it.
- Consequence: upstream-block logging stops for the surviving proxy with no error line; the observer's sends fail silently by design.
- Reasoning: comparing `st_ino`/`st_dev` of the path with the bound socket before unlinking would make the holder identify its own file.

### C7. `return_rcode` is not reset for the SafeSearch chase, so an error rcode from the first lookup can survive it
- Reach: supported. Confidence: suspicion.
- Where: `proxy:368-370`, `proxy:393-404`; module `module:7343-7363`, `module:7295-7297`, `module:7690-7698`.
- What is wrong: the first upstream reply sets `qstate.return_rcode` to its error rcode (SERVFAIL, REFUSED). The module plants the CNAME and asks for a restart. `_chase_cname` replaces `return_msg` and leaves `return_rcode`. The module resets it to NOERROR only when the chase found an address or a baked address exists. On the remaining branch (no address, no baked address for the type) it finishes with the old rcode.
- Scenario: a SafeSearch CNAME name whose own lookup fails in Unbound, whose target has no address of the asked type, and for which no baked address is configured.
- Consequence: the client gets a bare SERVFAIL or REFUSED where the same query, after a first lookup that succeeded, gets NOERROR with the lone CNAME (`test_safesearch.py:218-224`). The answer depends on a lookup the module had already decided to discard. Inside Unbound the restarted iterator sets the rcode afresh.
- What would settle it: run `nobaked.example.` through `Frontend.resolve` with a first reply of rcode 2.

### C8. The upstream TCP connection retries after a timeout, though the comment says only an idle close is retried
- Reach: default. Confidence: likely.
- Where: `proxy:642-659`.
- What is wrong: `reused` is true for any failure on a connection that had been used, including a read timeout. The loop then reconnects and sends the query again. The first query on a connection gets one attempt.
- Scenario: a TCP or DoT client sends two queries on one connection; Unbound takes longer than `--timeout` on the second.
- Consequence: the same query costs one timeout as the first on a connection and two as a later one (10 s by default instead of 5 s), and Unbound receives it twice. The result of a request depends on what the connection carried earlier.
- Reasoning: `test_hostile.py:279` covers only the idle-close case.

### C9. A UDP task cancelled before its first step leaves `udp_inflight` one too high
- Reach: latent. Confidence: likely.
- Where: `proxy:572-573`, `proxy:575-588`, `proxy:500-503`.
- What is wrong: the counter is incremented in `datagram_received`, and decremented in a `finally` inside the coroutine. A task cancelled before it first runs never enters the `try`.
- Scenario: `stop()` cancels tasks spawned in the same loop iteration. Today that only happens at shutdown, when the counter no longer matters.
- Consequence: none today; any later reuse of a `Frontend` after `stop()`, or any other cancellation path, would leak slots toward the 512 cap.

### C10. A chase reply that is truncated or carries an error is treated as "the target has no address"
- Reach: supported. Confidence: suspicion. Outside lens (correctness).
- Where: `proxy:399-402`.
- What is wrong: the chase reads only `answers`. The rcode and the TC bit of the chase reply are ignored. Over UDP a large answer for the target comes back truncated with no answers.
- Consequence: the client gets the baked address, or the lone CNAME, where a TCP retry would have produced the live address. Accepted data (the TC signal) is dropped silently.

### C11. Every query is logged as `reply`, never `cache`
- Reach: default. Confidence: likely. Outside lens (parity).
- Where: `proxy:411-413`; `unbound_shim.py:7-10` says the cache callbacks are not modelled; module `module:3849-3860`, `module:3637-3643`.
- What is wrong: Unbound's cache hits are invisible to the proxy, so the module's `reply_cache` path never runs. The log's type column and the TTL column no longer describe what happened.
- Consequence: Reports that split replies by cache and non-cache show zero cache hits in proxy mode; the logged TTL is the remaining TTL without the `cache` marker.

### C12. Shutdown can be cut short by the rc script's KILL at 5 s while the module still holds queued counter and log writes
- Reach: supported. Confidence: suspicion.
- Where: `proxy:759-762`, `proxy:130-135`; module `module:3948-4030` (five joins of up to 5 s each); `inc:4087-4092`.
- What is wrong: the module batches counter updates and log lines in worker threads and flushes them in `deinit`. The rc stop sends KILL five seconds after TERM. `deinit` may wait up to 5 s per thread.
- Scenario: an apply restarts the proxy (every full reload does) while a watcher or worker is slow to stop.
- Consequence: queued counter increments and log lines of the last second are lost. A TERM that arrives during the module boot kills the process outright, since the handlers are installed only after the boot (`proxy:754-757`); nothing is pending then.
- What would settle it: timing `deinit` on a box with large lists.

### C13. The observer socket is world-accessible between `bind` and `chmod`
- Reach: hostile. Confidence: suspicion. Outside lens (security).
- Where: `proxy:447-448`.
- What is wrong: the socket file is created with the process umask and tightened afterwards. A local user who sends in that window is accepted; after it, permission is checked per send, so the window is the only exposure.
- Consequence: a local user could inject one forged upstream-block row. Setting the umask around `bind` closes it.

### C14. A module that asks for a restart without replacing the message gets the chase discarded
- Reach: latent. Confidence: likely.
- Where: `proxy:373-376`, `proxy:414-415`.
- What is wrong: `relay` is set when MODDONE left `return_msg` identical. If the state is `MODULE_RESTART_NEXT` and Unbound's own answer is a single CNAME, `_chase_cname` accepts it as "planted", chases, runs MODDONE again, and `_send` then returns the stale `relay` bytes.
- Consequence: none with the shipped module, which always replaces the message before restarting. A future module change would silently serve the pre-chase answer.

### C15. `boot()` records the stderr to restore before it knows the install will succeed
- Reach: latent. Confidence: likely.
- Where: `proxy:118-119`, `unbound_shim.py:440-441`.
- What is wrong: a second `boot()` without `shutdown()` overwrites `_stderr_before_boot` with the module's logger object, then `install()` raises "already installed". The later `shutdown()` restores `sys.stderr` to the logger, not to the real stream.
- Consequence: only tests can reach it today; stderr stays redirected for the rest of the process.

## 2. Inventory

Obligations: O1 every change reaches the holder, O2 undone changes, O3 intermediate states, O4 nothing accepted is lost, O5 no history dependence, O6 identity.

| # | Holder | Source of truth | O1 | O2 | O3 | O4 | O5 | O6 |
|---|---|---|---|---|---|---|---|---|
| 1 | Bound listen sockets (`proxy:729-733`) | Addresses of the box, via the rc script | fails: C2, C3 | n/a | holds: sockets bound before boot, UDP queues in the kernel | holds | fails: depends on what existed at start (C2) | holds: one socket per address |
| 2 | TLS context (`pfsense_dot.py`) | `config.xml` | fails: C4 | n/a | holds: temp files removed by the context manager, read at `pfsense_dot.py:102-113` | holds | fails: a respawn refreshes it (C4) | holds |
| 3 | Imported module and its lists and ini (`unbound_shim.install`) | Files in `/var/unbound` | holds: `inc:13538-13543` restarts the proxy with the Resolver; lists by the module's own watcher. assumed: the zero-downtime path is the module's unchanged code | assumed | assumed (module code) | n/a | holds | holds |
| 4 | `shim.callbacks` | The module's registrations | holds: set in `init_standard`, cleared in `uninstall` (`unbound_shim.py:481`) | holds | holds | n/a | holds | holds: one module per process; the observer test uses its own dict |
| 5 | `builtins`, `sys.modules`, `sys.path` saved copy `_saved` | Process state before install | holds: restored at `unbound_shim.py:469-480` | holds: failure path calls `uninstall` (`:457-459`) | holds | holds | holds | holds |
| 6 | `_stderr_before_boot` | `sys.stderr` | fails in a latent case: C15 | holds | holds | n/a | fails: C15 | n/a |
| 7 | Per-query `qstate` (`return_msg`, `return_rcode`, `ext_state`) | Unbound's reply and the module's edits | holds: fresh per query (`proxy:353-355`) | fails: C7 (rcode of the discarded first lookup) | holds | holds | fails: C7 | n/a |
| 8 | `relay` bytes | Unbound's reply, valid only while the module left it alone | holds for the shipped module: every module edit goes through `set_return_msg` (new object) or `return_rcode`, both checked at `proxy:373`; in-place edits are `rep.security` only, which is not on the wire | fails latent: C14 | holds | holds | holds | holds |
| 9 | Total-queries counter and `dns_reply.log` | Queries answered | fails: C1 (double), C11 (kind) | n/a | n/a | suspicion: C12 | holds | n/a |
| 10 | `udp_inflight` | Live UDP tasks | fails latent: C9 | n/a | holds | n/a | holds | n/a |
| 11 | `udp_overloaded`, `tcp_overloaded` | "An overload is in progress" | fails: C5 | n/a | n/a | n/a | fails: C5 | n/a |
| 12 | `_clients` set | Open client connections | holds: added after the cap check with no await between (`proxy:523-532`), discarded in `finally` | holds | holds: a handshake holds its slot | n/a | holds | holds |
| 13 | `_malformed_reported` | "A malformed report was warned about" | holds as designed: once per process | n/a | n/a | n/a | holds | n/a |
| 14 | Observer socket file | The live proxy's bound socket | holds in the rc flow; fails latent: C6 | holds: stale file replaced (`proxy:437-444`), non-socket left alone | suspicion: C13 window; a failure after `bind` leaves a file that the next start replaces | holds by design: a lost report is documented | holds | fails latent: path does not identify the owner (C6) |
| 15 | Observer report (JSON datagram) | Unbound's raw upstream response | holds: one per response (`pfb_upstream_observer.py:80-99`) | n/a | n/a | holds by design (drops documented) | holds: one row per upstream fetch, same as the module inside Unbound (`test_integration_unbound.py:613`) | holds apart from qclass, which is not carried and defaults to IN (`proxy:288`) |
| 16 | `_TcpUpstream` connection | Unbound's TCP session | holds: any error closes it (`proxy:655-656`), so a late reply cannot be read as the next one | n/a | holds | holds | fails: C8 | holds: one per client connection, header carries that client |
| 17 | `_ReplyCatcher` future | Unbound's UDP reply | holds: connected socket, id matched (`proxy:604-606`) | n/a | holds | holds | holds | holds: fresh socket per query; id only, which is enough on a connected socket |
| 18 | Chase message (`proxy:393-404`) | Planted CNAME plus the target's answer | holds | fails: C7 | holds | fails: C10 | fails: C7 | holds |
| 19 | Pidfiles, rc script (PHP, out of scope) | Running process | not examined beyond `inc:4027-4144` | | | | | |
| 20 | Module memo `decisionDB` and snapshot generation | Lists | assumed: unchanged module code, same threading as inside Unbound; unexamined | | | | | |
| 21 | Tests (19 files) | Product behaviour | read for what they pin about rows 1-18: skip without retry (`test_listen_errors.py`), drain-to-zero (`test_connection_limits.py:221`), REFUSED logged once (`test_frontend_e2e.py:236`), idle-close retry (`test_hostile.py:279`). No test pins C1, C7, C8 | | | | | |

## 3. Outside my lens

- `proxy:362`: one warning line per unanswered query while Unbound is down; the log grows without bound.
- `proxy:530-531`: an exception between the cap check and `_clients.add` leaves the writer open.
- `unbound_shim.py:448`: the module dir is first on `sys.path` for every later import in the process.
- `inc:13538-13543`: every full reload restarts the proxy, so port 53 is closed while the module boots.
- The rc line at `inc:4061` never passes `--no-module`; I did not find what does.

## Not checked

- `tests/dns_proxy/test_integration_unbound.py`, `test_hostile.py`, `test_dot.py`, `test_dnswire.py`, `dot_helpers.py`, `frontend_constants.py`, `hang_guard.py`: test names and the parts tied to a candidate were read, not every line.
- The module's reload watcher, control and query channels, and `decisionDB` races (inventory row 20).
- The PHP move and restore of the Resolver, the saved snapshot and the pidfile handling.
- Boot ordering on a real pfSense box (C2), any ACME or certificate hook (C4), `deinit` timing (C12).
- C7, C8, C10 were reasoned from the code, not run.
