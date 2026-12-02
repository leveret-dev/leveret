# State-consistency lens: pfBlockerNG#3517, Python part (discovery)

Nothing was run and no private copy was made; every candidate comes from reading the code.

Paths: `P` = `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py`, `S` = `.../dns_proxy/unbound_shim.py`, `O` = `.../dns_proxy/pfb_upstream_observer.py`, `INC` = `src/usr/local/pkg/pfblockerng/pfblockerng.inc`.

## 1. Candidates

| # | Impact | Reach | Sure? | Where | What is wrong |
|---|---|---|---|---|---|
| C1 | High | supported | likely | `P:230-239`, `P:729-733`; `INC:4131-4144` | An address skipped at start is never bound later. |
| C2 | Medium | supported | likely | `P:724`, `P:732-733`; `INC:4040`, `INC:4140` | A changed DoT port or certificate reference does not reach a running proxy on apply. |
| C3 | Medium | supported | suspicion | `P:736-758`; `INC:12226`, `INC:13078-13089`, `INC:4115` | "Running" means the pidfile is valid, not that the module booted or anything is served. |
| C4 | Medium | latent | likely | `P:437-456`, `P:494-499` | A second proxy on the same module dir takes the observer socket, and the first one's stop deletes the second's. |
| C5 | Low | latent | likely | `S:230-245`; `P:256-260`, `P:371-374` | `DnsMsg` holds a reply twice; an in-place edit of `rep` never reaches the wire. |
| C6 | Low | latent | likely | `S:196-227` | RRset grouping depends on record order. |
| C7 | Low | latent | suspicion | `S:437-460`, `S:463-481` | `uninstall()` leaves `pfb_dnsbl_regex_rules` in `sys.modules`, filed by name only. |
| C8 | Low | supported | suspicion | `P:433-456`; `O:80-99` | Upstream-block reports sent while the proxy is booting or restarting are lost silently. |
| C9 | Nit | default | sure | `P:567-573`, `P:575-588`, `P:500-503` | `udp_inflight` is not decremented for a task cancelled before its first step. |
| C10 | Low | supported | suspicion | `INC:12290`, `INC:12533-12535`; module `pfb["forwarding"]` | A forwarding toggle on the Resolver page leaves observer and proxy stale until the next pfBlockerNG reload. |

**C1. Skipped listen address is permanent.**
- Scenario: the proxy starts while a configured address is not assignable (boot before DHCP, PPPoE or VPN is up, an IPv6 address still tentative, a CARP VIP not yet configured). `bind_all` logs a warning and skips it. The address then appears with the same value the rc script already carries.
- Wrong outcome: the next apply regenerates an identical script, so `pfb_dns_proxy_ensure_running()` does not restart. Clients on that address get no DNS, because Unbound is on loopback only.
- Reasoning: the holder is the set of bound sockets, the source is the box's addresses, and the only refresh compares rc-script text. `daemon -r` heals only the case where nothing binds, since a partial bind never exits. The PR body says an address change reaches the proxy on the next apply, which holds only when the address text changes.
- Settle: start the proxy with one `--listen` address absent, add the address, call `pfb_dns_proxy_ensure_running()`, and check for a restart.

**C2. DoT settings are read once at start.**
- Scenario: with the proxy on, the admin changes the Resolver's TLS port or SSL certificate, then applies.
- Wrong outcome: the proxy keeps the old port and certificate. The rc script carries only `--dot --pfsense-config`, so its text is unchanged and no restart follows.
- Reasoning: the PR's known limits cover certificate renewal ("an apply performs [a restart] when the script changes"), but the script never changes for a renewed certificate, a new `sslcertref` or a new `tlsport`. A changed `unbound/port` does reach the proxy, because it is in the script.
- Settle: change `tlsport`, run a quiet apply, compare the rc file before and after.

**C3. Liveness is the pidfile.**
- Scenario: `boot()` takes tens of seconds on large lists, or fails every time (bad ini or manifest) so `daemon -R 5` relaunches in a loop.
- Wrong outcome: `pfb_dns_proxy_running()` is true for most of that time, so convergence, the "module wired" predicate and the widget report a live module host while LAN DNS is down or unfiltered-absent.
- Reasoning: the sockets are bound before boot and the pidfile is written by `daemon` at launch. UDP queries queue in the socket buffer during boot and are answered late or dropped.
- Settle: make `init_standard()` fail and read `pfb_unbound_py_module_wired()` and the apply ledger.

**C4. Observer socket ownership is not checked.**
- Scenario: a second proxy starts on the same module dir while the first lives (manual start beside the supervisor, or a test). Only one address needs to bind, per C1's skip rule.
- Wrong outcome: `serve_observer` unlinks any existing socket without checking for a live owner, so the first proxy stops receiving reports. When the first stops, `stop()` unlinks `path`, which is now the second's socket, and upstream-block detection is off until restart.
- Reasoning: `stop()` deletes by name, not by the inode it created.

**C5. Two copies of one reply.**
- Scenario: the module edits `return_msg.rep` in place during MODDONE (a TTL, an rrset, a count).
- Wrong outcome: `_answer` serialises `msg.answer/authority/additional`, built once in the constructor, so the edit is lost. On the relay path the identity test `return_msg is unchanged` also treats the reply as untouched and passes Unbound's bytes through.
- Reasoning: today the module only sets `rep.security` in place and replaces the message through `set_return_msg`, so nothing reaches this. Only `rep.flags & AA` is read live.

**C6. Order-dependent rrsets.**
- Scenario: a reply whose RRSIG precedes the RRset it covers.
- Wrong outcome: the RRSIG becomes its own rrset, so `an_numrrsets` and `rrsets[0].rk.type_str` differ from the same records in the usual order. The module's `an_numrrsets > 1` CNAME gate and the logged type follow.
- Reasoning: `by_key.get(covered)` misses when the covered set is not yet seen. Unbound normally emits the set first.

**C7. Stale helper module across boots.**
- Scenario: one process boots twice from different module dirs (tests do this).
- Wrong outcome: the second boot reuses the first dir's `pfb_dnsbl_regex_rules`. Production boots once, and the test dirs symlink the same file, so no effect today.

**C8. Lost reports during proxy start.**
- Scenario: Unbound is already forwarding while the proxy boots or restarts; the socket exists only after `boot()` returns.
- Wrong outcome: upstream blocks in that window are not logged or counted, and Unbound then caches the blocked answer, so no later report comes until the TTL ends. The observer swallows `OSError` by design; the docstring states the loss but not the cache follow-on.
- Settle: check whether a cache hit in Unbound fires `query_response` (I believe not).

**C9. Counter leak at stop only.** The decrement lives in `_handle`'s `finally`, which a task cancelled before it first runs never enters. The process is exiting, so nothing observes it.

**C10. Forwarding state has three holders.** The `python_script` config key, the ini's `forwarding` value and the proxy's in-memory `pfb["forwarding"]` are all written or read only on a pfBlockerNG reload. Turning forwarding on from the Resolver page leaves no observer loaded and upstream blocks unlogged until then. Non-proxy mode has the same ini staleness; the observer key is the new holder.
- Settle: confirm no Resolver-save hook calls `pfb_unbound_python()`.

## 2. Inventory and verdicts

Obligations: 1 change reaches holder, 2 undo, 3 intermediate states, 4 nothing lost, 5 history-independent, 6 identity.

| Holder | Source | Verdict |
|---|---|---|
| Bound sockets (`listeners`, `dot_listeners`) | Box addresses; rc-script `--listen`/`--port` | 1 fails (C1). 3: bound before boot, queries queue (C3). Others hold. |
| TLS context and DoT port | `config.xml` `sslcertref`, `tlsport`, cert data | 1 fails (C2). 3 holds: PEMs go through a 0700 temp dir removed before return. |
| Module in-memory state (lists, ini, bypass list, SafeSearch) | Files in `/var/unbound` | 1 holds as far as read: the proxy restarts on the same non-swap path that restarts Unbound (`INC:13538`); the swap path uses the module's own watcher. Runtime `addbypass` entries are lost on restart, as with an Unbound restart. |
| `pfb["forwarding"]` and observer wiring | Resolver `forwarding` | 1 suspect (C10). |
| Observer socket file | The proxy process that bound it | 4 and 6 fail (C4). 3: a stale socket after SIGKILL is replaced at next start, which holds. A failed `chmod` leaves the file behind, harmless. |
| Observer report (client, qname, qtype, flags, opts) | Unbound's qstate at the upstream response | 6 holds: each report is self-contained and stateless. 4: loss is by design (C8). Client attribution takes the first `reply_list` entry, as the module does in Unbound. |
| `shim.callbacks` | Module registration in `init_standard` | 1, 2 hold: cleared in `uninstall()`, which every failure path of `boot()` and `shutdown()` reaches. |
| `builtins`, `sys.modules["pfb_unbound"]`, `sys.path`, `sys.stderr` | Pre-install values in `_saved`, `_stderr_before_boot` | 2 holds for these. `pfb_dnsbl_regex_rules` and the CWD are not restored (C7; CWD is documented). |
| `DnsMsg.rep` versus RR lists | The RR lists | 1 fails latently (C5). 5 fails latently (C6). |
| `relay` bytes versus `return_msg` | Unbound's reply | Holds for today's module: every change replaces the message or the rcode, and both are compared. In-place edits: C5. |
| `_TcpUpstream` connection | One client connection plus its PROXYv2 header | 6 holds: one per client connection, header fixed at creation. 2 holds: any timeout or error closes it, so a late reply cannot be read as the next answer. The retry fires only for a reused connection. |
| UDP forward socket | One query | 6 holds: new connected socket per query, reply id checked. |
| `udp_inflight`, `udp_overloaded` | Live `_handle` tasks | Holds except C9. The overload flag resets only at zero in flight, by design. |
| `_clients`, `tcp_overloaded` | Live TCP/DoT handlers | Holds: no await between the cap check and the add; removal in `finally`. |
| `_tasks` | Spawned UDP tasks | Holds: done-callback discards. TCP handlers are not tracked, but `shutdown(module)` runs with no await after `stop()`, so no handler calls the module after `deinit`. |
| `_malformed_reported` | First malformed report | Holds: once per process, by design. |
| `dnswire.encode` `seen` map | Bytes already written | 6 holds: keys are lower-cased suffixes, offsets always point at owner or question names, capped at 0x4000. |
| Name text versus wire labels | Wire labels | 4 holds: `_label_text` and `name_to_labels` round-trip every octet. |
| Pidfiles (PHP side) | The proxy process | 1 suspect (C3). |
| Unbound's message cache | Upstream answers | Holds: the proxy decides before forwarding and re-runs MODDONE on every reply, so the cache holds only real answers; `no_cache_store` being ignored has no effect. |
| Module files written by the host (applied markers, status ledger, sqlite) | The single module host | Holds by the PHP gating read (`$module` requires no snapshot); transition windows not traced. |

## 3. Outside my lens

- Unbound keeps a plain listener on `127.0.0.1:5354`; a local process can query it and skip DNSBL.
- `_forward_udp` turns an ICMP port-unreachable into an immediate SERVFAIL during every Unbound restart.
- The SafeSearch chase query uses a 1232-byte OPT or none, not the client's size; a built answer could exceed a non-EDNS client's 512 bytes without TC.
- `operate()` runs on the event loop thread; a slow regex stalls every client.
- Between `bind()` and `chmod(0600)` the observer socket has umask-default permissions.
- `isvalidpid` on the pidfile does not check that the pid is the proxy.

## 4. Not checked

- Tests under `tests/dns_proxy/`: only `conftest.py`, `hang_guard.py` and the first 140 lines of `frontend_helpers.py` were read. The 13 test files, `dot_helpers.py`, `frontend_constants.py` and the rest of `frontend_helpers.py` are unexamined for this lens.
- `pfb-issues.md` was not read.
- Whether Unbound's `query_reply.addr` shows the PROXYv2 client or the proxy's loopback address; the PR's smoke evidence says the client.
- Whether Unbound lower-cases `qinfo.qname_str`. The module's own comment says wire case is preserved, so I dropped a mixed-case candidate.
- Transition windows where both Unbound and the proxy could host the module and write the same marker and sqlite files.
- Link-local Group Policy bypass entries with a zone id against the proxy's scope-stripped client address.