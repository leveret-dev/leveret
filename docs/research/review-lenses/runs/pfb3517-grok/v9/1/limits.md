# Focused review: overlap, limits, hostile parties (run 1)

Checkout `pfb-3517` @ `8ce115ea7e36968faba216c9769fa5c4b268c29b`. Python DNS proxy only. Pre-walk file was read (`out9-grok/1/prewalk-limits.md`) and the places below include it; the walk was built from the code, not from that list.

Actors while this process runs: other asyncio tasks on the one loop (including the same handler entered again only after an await); the module's daemon threads (reload, control, query, db, async I/O, log listener, timed control helpers); a second proxy process; `daemon(8)` and the rc stop script; Unbound on `127.0.0.1:5353`; a client; a same-uid local process; an upstream DNS server; PHP rewriting `config.xml`.

## Candidates

### 1. One client can take every TCP, DoT and UDP slot

- Reach: `default`. Confidence: `sure`.
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:523` (TCP/DoT) and `:567` (UDP). Caps: `:90` `MAX_TCP_CLIENTS = 128`, `:89` `MAX_UDP_INFLIGHT = 512`. The rc script listens on the Resolver's addresses plus loopback (`pfblockerng.inc:4037`).
- What is wrong: both caps are one process-wide pool. The TCP check is `len(self._clients)`, with no address in the key. UDP increments `udp_inflight` before looking at `addr`. TCP and DoT share the pool (`:90`, and `_tcp_client` is the DoT handler too).
- Scenario: one host opens 128 connections (or stalls 128 DoT handshakes; a handshake holds the slot, `:535`, for `TLS_HANDSHAKE_TIMEOUT` 10s, then a completed connection is held by sending a query whenever the 30s read budget would otherwise fire). Or it sends 512 UDP queries that the module forwards and Unbound does not answer before `--timeout` (default 5s).
- Consequence: further TCP and DoT clients are closed at accept (`_turn_away`), and further UDP queries are dropped on the floor, for every other client, until the first host's slots drain. Spoofed UDP sources also receive the reply (`:584`), so the same flood is a reflection path off whatever addresses the proxy listens on. There is no per-sender budget.
- Reasoning: the counters match the code; nothing else in the accept or datagram path divides them by peer. `tests/dns_proxy/test_connection_limits.py` and `test_hostile.py` drive the global numbers from one client.

### 2. Cheap queries are not rate-limited, and they run on the only thread

- Reach: `default`. Confidence: `sure`.
- Where: `pfb_dns_proxy.py:537` (TCP loop) and `:565` (`datagram_received`). `module.operate` is synchronous at `:358`.
- What is wrong: the caps bound how many queries are in flight, not how fast a client may finish them. A DNSBL hit, a header reject, or a 0-length TCP frame (`readexactly(0)` then `resolve` returning `None` because `len(wire) < 12`) returns immediately and frees the slot. Over-cap TCP connections are still accepted (backlog 100, `:213`) and closed inside a task on that same loop.
- Scenario: one TCP connection sends 2-byte frames with length 0, or one UDP sender sends blocked names as fast as the socket will take them.
- Consequence: the event loop spends its time on that client. Other clients' timeouts, accepts and replies wait. The 512/128 caps stay near empty, so they never shed the load.
- Reasoning: `_tcp_client` has no token, delay or byte budget between iterations. UDP drop runs only when `udp_inflight` is already at the cap, which a fast `operate()` never approaches.

### 3. A list reload freezes DNS for the length of the Python rebuild

- Reach: `supported`. Confidence: `likely`.
- Where: `pfb_unbound.py:890` (`_reload_run_swap`, "off the query threads") and `:2243` (watcher started from `init_standard`, which `boot()` runs inside the proxy). The proxy's accept loop is the asyncio thread in `pfb_dns_proxy.py:470`.
- What is wrong: the watcher is a Python thread. The rebuild is Python. On this process every client query is also Python (`operate`, parse, write). While the watcher holds the GIL, the event loop does not run, so the "off the query threads" split does not keep answers moving. Unbound's C workers could; this process has none.
- Scenario: PHP advances the reload sentinel while clients are querying. The watcher passes the RAM gate and builds a new snapshot.
- Consequence: DNS on every listener stalls until the build releases the GIL. Client timers and the proxy's own `wait_for` deadlines do not fire during the stall, then a herd of retries hits a cold loop. UDP slots stay occupied by tasks that are runnable and not running, and once 512 are queued new UDP is dropped.
- What would settle it: a reload of a large list under a concurrent query timer. I did not run one.

### 4. One catastrophic regex stalls every listener, and the evict ceiling does not stop it

- Reach: `supported`. Confidence: `sure`.
- Where: `pfb_dns_proxy.py:358` (`_operate` on the event loop, no deadline). `pfb_unbound.py:5329` `_regex_timed_search`: the comment at `:5334` says no timeout is attempted; eviction is decided only after `pattern.search` returns (`:5347`).
- What is wrong: user and feed regexes run inside `operate` on the only DNS thread. The 100ms evict default (`REGEX_EVICT_MS_DEFAULT`, `:5225`) is a measurement, not a bound.
- Scenario: a loaded pattern whose search does not return quickly, and a qname that reaches it (`_required_literal` misses, so the pattern is always-run, `:5319`).
- Consequence: every UDP and TCP client waits on that one search. `stop()`'s `gather` (`pfb_dns_proxy.py:503`) also waits, because a cancelled UDP task cannot leave `operate` until the search returns. The rc script sends KILL 5s after TERM (`pfblockerng.inc:4087`), so shutdown becomes SIGKILL mid-request.
- Reasoning: the search call is ordinary `re.search` on the calling thread. The proxy adds no watcher thread and no timeout around `_operate`.

### 5. Upstream TCP `drain()` can wait forever, and SIGTERM does not cancel that wait

- Reach: `supported`. Confidence: `sure`.
- Where: `pfb_dns_proxy.py:651`. The reads around it use `wait_for(..., self.timeout)` (`:647`, `:653`). The client-facing drain uses `TCP_IDLE_TIMEOUT` (`:546`). `stop()` cancels only `self._tasks` (`:500`), and `spawn` (`:460`) is called only from the UDP path (`:573`).
- What is wrong: `_TcpUpstream.__call__` writes the proxied query and then `await self._writer.drain()` with no deadline. A TCP handler blocked there is not in `_tasks`, so `stop()` does not cancel it. `asyncio.run` would cancel it only after `serve()` returns, and `serve()` is stuck inside `stop()`'s `gather` only for UDP; a TCP-only stall lets `stop()` return and then `shutdown()`/`deinit` run while the handler is still inside `drain`. The rc KILL at 5s is what ends it.
- Scenario: Unbound (or whatever `--upstream` is) accepts the PROXYv2 connection and stops reading. The kernel send buffer fills. The next `drain()` does not return. Default upstream is `127.0.0.1:5353` (`pfblockerng.inc:4032`). One stuck peer wedges every forwarding TCP client, up to 128 slots, for the life of the process.
- Consequence: those clients get no answer and no TCP slot is freed. New TCP and DoT clients are turned away. UDP still has its own timeout. The docstring's "wait for Unbound before answering SERVFAIL (default 5)" (`:15`) does not cover this wait. `test_a_tcp_client_that_stops_reading` stubs `StreamWriter.drain` only when the sockname port is the client-facing server, so it never blocks the upstream drain.
- Reasoning: traced both drains and the task set. No second timeout wraps `drain` on the upstream writer.

### 6. `--timeout` accepts a non-finite wait

- Reach: `supported`. Confidence: `sure`.
- Where: `pfb_dns_proxy.py:678` (`type=float`, no range check), passed into `Frontend` at `:741` and then `asyncio.wait_for` in `_forward_udp:625` and `_TcpUpstream:647`.
- What is wrong: `inf` never satisfies a `wait_for` deadline. `0` or negative expires immediately (SERVFAIL). The rc script does not pass `--timeout`, so the service default stays 5. Any other invocation can set it.
- Scenario: the process is started with `--timeout inf`.
- Consequence: each forwarded UDP query holds one of the 512 slots and a socket until a reply arrives. A silent upstream pins all 512 slots permanently, and every later UDP query is dropped. TCP reads wait the same way; combined with candidate 5, TCP has no finite wait at all.
- Reasoning: `wait_for` schedules `loop.time() + timeout`. Added to `inf` that deadline does not arrive.

### 7. Non-zero opcode skips the filter, the log and the RR cap

- Reach: `default`. Confidence: `sure`.
- Where: `pfb_dns_proxy.py:337`. Test that locks the behavior in: `tests/dns_proxy/test_frontend_e2e.py:192` (`test_non_query_opcode_bypasses_the_module_and_goes_to_unbound`), using a NOTIFY whose qname is `blocked.example` and asserting the module log stays empty and the canned upstream bytes are returned.
- What is wrong: after the QR-bit drop, any opcode other than QUERY is forwarded as the original wire. `MAX_QUERY_RRS`, `dnswire.parse`, and `module.operate` never see it.
- Scenario: a client sends opcode 4 (or any of 1–15) with a name the DNSBL would block, on UDP or TCP.
- Consequence: the client is not blocked and not logged. They receive whatever Unbound sends back, unchanged. A large TCP message (up to 65535 bytes) is forwarded under the same path, one at a time per connection.
- Reasoning: the branch is before the count check and before `operate`. I did not run Unbound to see which opcodes it answers with data; the proxy's own behavior is fully determined here. What would settle the practical payoff is Unbound's opcode switch on the PROXYv2 port.

### 8. TCP upstream replies are not checked against the query

- Reach: `hostile`. Confidence: `sure`.
- Where: `pfb_dns_proxy.py:653` (read `size` bytes, return them). UDP does check the id, on a connected socket (`:605`). Relay of unchanged bytes is `:373`. A rebuilt answer uses the client's id (`dnswire` encode from `_answer`, `:260`).
- What is wrong: the TCP upstream stream is demuxed only by "the next length-prefixed blob". There is no check of the id, the QR bit, or the question. Bytes left from an extra message become the next query's reply. `_chase_cname` uses this same `forward` for the chase (`:400`).
- Scenario: the upstream writes two DNS messages for one query, or writes a message whose id is not the client's. The client's next query on that connection (the proxy allows one in flight, then loops) reads the leftover.
- Consequence: if the module leaves the message alone, the client is sent those raw bytes (often a mismatch the stub drops). If the module replaces the message, `_answer` stamps the client's id onto records taken from the leftover message, and the client accepts an answer built from the wrong payload.
- Reasoning: `_ReplyCatcher` shows the UDP path knows how to ignore a mismatched id (`test_hostile.py:374`). `_TcpUpstream` has no equivalent. A normal Unbound should not write the extra message; a peer on `--upstream` can.

### 9. Observer caps drop the whole report, so one fat option hides an upstream block

- Reach: `hostile`. Confidence: `sure`.
- Where: `pfb_dns_proxy.py:271` (`json.loads` then the caps) and `:95` (`MAX_REPORT_OPTIONS = 8`, `MAX_REPORT_OPTION_HEX = 8192`). The sender copies every option with no cap (`pfb_upstream_observer.py:89`). The callback only runs after `_upstream_report` returns (`:424`).
- What is wrong: the limits are applied to the already-parsed object, and a failure drops the entire datagram. The comment at `:95` says an upstream reply carries a handful of options and that 8192 hex digits is more than a UDP reply holds. The sender also runs for TCP upstream responses, and EDNS option counts are not limited to 8.
- Scenario: a forwarded response carries 9 EDNS options, or one option whose hex encoding is longer than 8192 digits. The observer's `sendto` succeeds (the JSON fits a unix datagram). The proxy raises `ValueError` and returns.
- Consequence: `inplace_cb_query_response` does not run. An upstream block in that response is not logged and the Upstream counter is not incremented (`pfb_unbound.py:3918` and `:3319`). The client still gets Unbound's rewritten reply. Repeating the oversized option blinds detection for every such response. The first malformed datagram also sets `_malformed_reported` (`:427`), so later ones are silent.
- Reasoning: `test_upstream_observer.py:263` expects "too many options" and "option data over the cap" to be dropped. That is the same path a real oversized report uses. `json.loads` runs before the cap, on the event loop (`:595`).

### 10. Any process running as the proxy user can forge upstream-block logs

- Reach: `hostile`. Confidence: `sure`.
- Where: `pfb_dns_proxy.py:447` (mode `0600` after bind) and `:267`. Attribution: `pfb_unbound.py:3300` rewrites a missing client to `127.0.0.1`, and `test_upstream_observer.py:222` asserts a report with `"client":""` is logged as `127.0.0.1`.
- What is wrong: the socket is authorized by uid only. The service drops to `unbound` (`pfblockerng.inc:4061`) and creates the socket in `/var/unbound`. Every other process with that uid can `sendto` it. The report's `client`, `qname` and EDNS extra text become the log row and can increment the Upstream sqlite counter. `json.loads` and `bytes.fromhex` run on the event loop before the caps reject the object.
- Scenario: a local process as `unbound` sends a datagram with an empty client, a chosen qname, and an EDE 15 option. Or it sends a socket-buffer-sized JSON blob first.
- Consequence: `dnsbl.log` gains an upstream-block row attributed to localhost (or any IP the sender put in `client`), and the Upstream counter moves. A large datagram is parsed on the DNS thread before it is refused. Other uids are excluded only after `chmod`.
- Reasoning: `_upstream_report` checks types and sizes, not provenance. The peer address of a unix datagram is not consulted (`_ObserverServer.datagram_received` passes only `data`, `:595`).

### 11. The observer socket is removed by path, and it is created with the process umask

- Reach: `supported`. Confidence: `likely`.
- Where: `pfb_dns_proxy.py:437` (lstat, unlink, bind, then `chmod` `0600`) and `:494` (`os.unlink(path)` in `stop()`).
- What is wrong: identity of the socket is the path string stored at bind time, not the inode. `stop()` unlinks that path even if a newer process has replaced it. `bind` applies the process umask; `chmod` is a later call. The `except` at `:453` closes the fd and does not unlink, so a failure after `bind` leaves the path in place at the umask mode. The service umask is whatever `daemon(8)` inherited.
- Scenario: two proxies overlap (two `restart_service` calls, or a manual start while one is still serving). The newer `serve_observer` unlinks the live socket and binds its own. The older `stop()` then unlinks the path. Separately, if `chmod` fails, or if umask is `002`/`000`, the path is group- or world-writable until chmod, and a same-directory writer can win the unlink/bind window.
- Consequence: the surviving process's observer path disappears. Upstream-block reports get `ENOENT` and are dropped (`pfb_upstream_observer.py:93`) until some later start binds again. A world-writable window lets another uid inject the reports in candidate 10.
- What would settle it: whether two rc starts can overlap on this box, and the umask of the `daemon -r` child. The rc stop waits until the pid is gone before the next start (`pfblockerng.inc:4058` and `:4071`), so a single-threaded restart does not overlap. The unlink-by-path behavior itself is in the code either way.
- Reasoning: `test_a_stale_socket_file_from_a_previous_proxy_is_replaced` covers a dead socket left on disk, not a live peer that still has `stop()` ahead of it.

### 12. Overload warnings re-arm only when the pool is completely empty

- Reach: `default`. Confidence: `sure`.
- Where: `pfb_dns_proxy.py:553` (`tcp_overloaded` cleared only in `if not self._clients`) and `:587` (`udp_overloaded` cleared only when `udp_inflight == 0`).
- What is wrong: the log line is once per episode (`:508`, `:568`). The episode ends only at zero, not when the count falls below the cap. One long-lived TCP client, or one UDP query still in flight, keeps the flag set.
- Scenario: a stub holds a TCP connection (normal for DoT). A burst hits 128 and logs once. The burst ends (127 connections). A later burst hits 128 again.
- Consequence: the later refusals are silent. The operator's only signal that clients are being closed or dropped does not fire again until every connection and every UDP query has drained.
- Reasoning: both flags are booleans with that single reset. The tests assert one line for one burst (`test_connection_limits.py`, `test_hostile.py:176`).

### 13. `decisiondb_max <= 0` stores every qname for the life of the process

- Reach: `supported`. Confidence: `sure`.
- Where: `pfb_unbound.py:6511` (`if 0 < self.maxsize < len(self._d)`), default `10000` at `:1693`, ini override `:1915`. The proxy process is the one that stays up; the shim comment at `unbound_shim.py:6` says the daemon runs for weeks and the message cache is intentionally not kept.
- What is wrong: `maxsize <= 0` disables eviction. `ConfigParser.getint` will return `0` or a negative value. Every distinct qname still does `decisionDB[name] = dec` from `operate`.
- Scenario: `MAIN.decisiondb_max = 0` in `pfb_unbound.ini`, then clients query unique names.
- Consequence: the proxy's RSS grows by one `Decision` per name until the process is restarted or the box is out of memory. The default `10000` does evict; this is the ini extreme the code allows.
- Reasoning: the comparison is `0 < self.maxsize`. No other cap trims the dict.

### 14. Legacy DNS-TXT control is authorized only by a loopback source address

- Reach: `supported`. Confidence: `sure`.
- Where: `pfb_unbound.py:7478`. The proxy stamps that address from the socket peer (`pfb_dns_proxy.py:530` and `module_qstate` in `unbound_shim.py:335`). The rc script always adds loopback listeners (`pfblockerng.inc:4037`).
- What is wrong: the command runs inside `operate` when `python_control_legacy` and `python_control` are on and `get_q_ip` is `127.0.0.1`, `::1`, or `::ffff:127.0.0.1`. The proxy maps IPv4-mapped addresses to IPv4 first (`:163`), so a mapped loopback still matches. Any local user can send UDP to `127.0.0.1:53`. `disable` sets `pfb["python_blacklist"] = False` for the whole process (`:3743`), optionally for up to 3600s.
- Scenario: the operator turns the legacy transport back on. A local user sends a TXT query for `python_control.disable.<seconds>` from 127.0.0.1.
- Consequence: DNSBL filtering turns off for every client, not only the sender. `addbypass` inserts an IP into `gpListDB` the same way. The default is off (`:7474`); the branch is still compiled into the process the proxy boots.
- Reasoning: the proxy does not add a second check. The peer address on loopback is any local uid.

### 15. Starting without `--user` loads `/var/unbound` as root

- Reach: `supported`. Confidence: `likely`.
- Where: `pfb_dns_proxy.py:19` (default is keep root) and `:736` (`boot` after an optional drop). `unbound_shim.py:442` `chdir`s to `--module-dir` and `exec_module`s `pfb_unbound.py`. The service does pass `--user unbound` (`pfblockerng.inc:4061`). Default `--module-dir` is `/var/unbound` (`:676`).
- What is wrong: if `--user` is omitted, the import runs as the starting uid, which is root when the process binds port 53. The files are whatever is in that directory at boot.
- Scenario: something writable by a non-root user under `/var/unbound` is replaced with a `pfb_unbound.py`, and an operator or script starts the proxy without `--user`.
- Consequence: that file runs as root.
- What would settle it: the ownership and mode of `/var/unbound` on a pfSense box. I did not have that filesystem; the package treats it as Unbound's working directory, which the unbound user can write.

### 16. DoT reads `config.xml` with no lock, while PHP writers take one

- Reach: `supported`. Confidence: `suspicion`.
- Where: `pfsense_dot.py:66` (`ET.parse` of `--pfsense-config`, default `/cf/conf/config.xml`). The writers' lock is `PFB_DNSBL_CONFIG_LOCK` (`pfblockerng.inc:3567`), held across their read-modify-write. The proxy is started with `--dot --pfsense-config /cf/conf/config.xml` when DoT was on (`:4040`).
- What is wrong: `read_settings` does not take that lock. It also reads the certificate private key (`:83`) into `DotSettings`, which `serve()` keeps for the process lifetime (`:724`).
- Scenario: a settings save rewrites `config.xml` while the proxy is in `_dot_setup`, before the privilege drop.
- Consequence: a torn file becomes `DotConfigError` and DoT stays off (plain DNS still serves, `:702`), or a torn certificate is loaded into the TLS context.
- What would settle it: whether `write_config` publishes by rename. I did not read that function.

### 17. rc KILL arrives while `deinit` is still joining watchers

- Reach: `supported`. Confidence: `likely`.
- Where: `pfb_unbound.py:3970` through `:4024` (five `join(timeout=5)` calls, sequential). `pfblockerng.inc:4087` sends KILL when `tick` is 5. `frontend.stop()` runs first (`pfb_dns_proxy.py:760`), then `shutdown`/`deinit`.
- What is wrong: the stop script's budget is 5s from TERM to KILL. `deinit` can block the event loop in `join` for up to 5s per watcher. A reload watcher inside `rebuild_and_swap` does not return to its wait until the build finishes (`:890`), so the first join can consume the whole budget.
- Scenario: restart during a list rebuild, or any watcher that does not observe the stop event within a couple of seconds.
- Consequence: the process is SIGKILLed inside `deinit`. The observer path is already unlinked (that happens at the start of `stop()`), so reports are dropped until the new process binds. Sqlite and the log listener get no clean `close`/`stop`. The module has a corrupt-DB recovery path; this is what forces it.
- Reasoning: the timeouts are in the source. I did not time a real rebuild.

## Walk

Places are the shared or limited objects and the entry points. "Sound" means I read the code those conclusions rest on.

1. **UDP inflight counter** (`_UdpServer.datagram_received`, `_handle`). Increment and the overload flag run with no await between them, so other tasks cannot sneak in. `finally` decrements on success, exception and cancellation. Dropped datagrams do not take a slot. Sound as a counter. The pool is global (candidate 1) and the warning resets only at zero (candidate 12). Fast queries never sit in the pool (candidate 2).

2. **TCP/DoT client set** (`_tcp_client`, `_turn_away`). The cap check and `_clients.add` happen with no await, so the count cannot pass 128 on this loop. Turned-away writers are not added. `finally` discards the writer on handshake failure, idle timeout, cancel and normal close. A handshake holds a slot for up to 10s; a connection that sends nothing holds it for one 30s `readexactly`, not for a timer that resets per byte. Sound for release. Global pool and shared DoT/TCP cap: candidate 1. Warning flag: candidate 12.

3. **Per-query UDP socket** (`_forward_udp`). One connected datagram socket per forwarded query, closed in `finally`, including when `create_datagram_endpoint` raises `EMFILE` (returns `None` before the socket exists). Replies must match the first two bytes; the socket is connected to `--upstream`, so the kernel also checks the source. The id is the client's id, not a proxy-chosen one. Sound against a random extra datagram from somewhere else. Cost at the cap: 512 sockets and up to 512 in-flight replies for `timeout` seconds (candidate 6 if that timeout does not fire). Local answers do not open a socket.

4. **TCP upstream connection** (`_TcpUpstream`). One connection per client connection, opened lazily, PROXYv2 header once, one retry if a reused connection fails, then `None`. Length reads are bounded by `timeout` and by a uint16 size (65535). `drain()` is not (candidate 5). The blob is not matched to the query (candidate 8). `close()` drops the writer on both failure and `finally` in `_tcp_client`.

5. **Timeouts.** Client reads and the client drain use 30s. DoT handshake uses 10s. Upstream connect and length-reads use `--timeout`. Documented defaults match the constants. `--timeout` itself is unbounded (candidate 6). `module.operate` has no timeout (candidates 3 and 4).

6. **`dnswire.parse` / names.** Pointers must target a lower offset (`dnswire.py:222`), hops stop at 127 (`:224`), a name stops at 255 octets (`:233`). Client queries are rejected before parse when `qdcount != 1` or the other sections sum to more than 8 (`pfb_dns_proxy.py:339`), so the pointer-chain bombs in `test_hostile.py` become a 12-byte FORMERR. Upstream replies are parsed with only the packet-size precheck (`dnswire.py:269`); a 64KB TCP reply is the bound. Trailing bytes are ignored (`:265`). I did not find a loop or an unbounded allocation on the client path. Sound.

7. **`resolve` header gate.** QR or a short header is dropped (`:334`), which cuts reflection of responses. Opcode ≠ 0 is forwarded raw (candidate 7). FORMERR for a bad count is header-only. `operate` failures become SERVFAIL (`:377`). One query's `qstate` is local. A second query can enter `operate` while the first is in `await forward` (the NEW/MODDONE split). See place 12.

8. **CNAME chase** (`_chase_cname`). One extra `forward`, after the first reply, not in parallel, so it does not hold a second UDP socket at the same time. A further `MODULE_RESTART_NEXT` is not chased (`:375` only runs once); the state falls through to SERVFAIL. The chase id is `secrets.randbits(16)`. The target name comes from the module's planted CNAME, then Unbound is asked directly, so that second lookup is not passed through `operate`. For SafeSearch the target is the configured name (`safesearch_cname_redirect`), not a client-chosen one. Sound as a bound. TCP chase shares candidate 8.

9. **Observer socket** (`serve_observer`, `stop`). Non-sockets are left alone (`:442`). A socket inode is unlinked and replaced. Mode is `0600` only after `chmod` (candidate 11). `stop` unlinks by the saved path (candidate 11). Reports are handled on the loop with no cap (candidates 9 and 10).

10. **`_upstream_report`.** `json.loads` is first; `RecursionError` is caught. Then qname length, u16 qtype/flags, client IP if non-empty, ≤8 options, ≤8192 hex digits, `bytes.fromhex`. Empty client is allowed and later logged as `127.0.0.1` (candidate 10). Over-cap drops the whole report (candidate 9). The checks do not run until the JSON object exists.

11. **Observer sender** (`pfb_upstream_observer.py`). Non-blocking `sendto`. `OSError` is swallowed so a missing proxy does not delay Unbound's answer. No cap on option count or size before `json.dumps` (candidate 9). One socket per Unbound process, created at `init_standard`.

12. **`operate` and shared module state.** I read `operate` (`pfb_unbound.py:7387`), `_decision_for`, `_LruCache`, `safesearch_entry`, and the DNSBL memo path. There is no lock around `operate`. On the proxy that matters less for two clients than it would on Unbound worker threads: the asyncio thread runs one `operate` at a time, and the other query continues only at `await forward`. Watcher threads do run during `operate`. `decisionDB` get/set hold `self._lock`. A memo from an older snapshot generation is replaced, not extended (`:6469`), so a reload between NEW and MODDONE causes MODDONE to recompute against the new generation rather than mixing axes of one `Decision`. I did not find a client-visible torn verdict on the paths I read. `gpListDB` is mutated from the control thread and read from `_gp_bypassed`; a single get/set is one store. Default cache size is 10000; `<= 0` is candidate 13. The pre-walk's note that 512 tasks enter `operate` with no serializer is the interleaving above, plus the GIL stall in candidate 3. `test_two_clients_asking_for_one_name_at_once` really does put two queries in flight: `udp_concurrent` / `tcp_concurrent` send every query with no await between sends (`frontend_helpers.py:287` and `:311`). UDP rounds are sequential around that pair. It checks the bypassed client and the filtered client each get their own answer. It does not overlap a reload, a regex stall, or a full cap.

13. **Watcher threads.** Started at the end of `init_standard` (`:2221`–`:2286`): db, async I/O, reload, control (if enabled), query channel. Reload build is candidate 3. Control commands are candidate 14 when they arrive via DNS; the file watcher is the same handler on a thread, and its `time.sleep` for a timed bypass is on that helper thread (`python_control_addbypass`), not on the event loop. Log queue 5000 and db queue 5000 drop when full (`:3431`, `:525`). Those queues are bounded. If the log listener failed to start, `pfb_log` falls through to `_log_entry_direct`, which can `sleep(0.25)` up to four times on the caller (`:3396`). That caller is the event loop when `operate` logs. I treated that as a consequence of a failed `pfb_setup_logging`, not a separate candidate; it is the same "sync work on the DNS thread" shape as candidate 4.

14. **Callback table** (`unbound_shim.callbacks`). Registered once at init, cleared in `uninstall`. `fire_reply_callback` and `fire_query_response` run on the event loop (reply path and observer path), so they do not overlap each other. A failing callback is logged and the reply still goes out (`:354`, `:366`). Sound for the table itself. The observer's ability to invoke `query_response` with a forged qstate is candidate 10.

15. **PROXYv2 identity** (`proxy_endpoints`, `proxyv2.header`). Source is the socket peer, not a header the client supplies. IPv4-mapped addresses become IPv4. A scope id is stripped. A dual-stack local address of the other family becomes the unspecified address of the client's family. The header is built by the proxy. UDP source addresses are still spoofable, and that spoofed address is what Unbound's ACL and the module's group-policy check see (candidate 1 for reflection; the bypassed client then receives the reply, the spoofer does not, unless they are that host). TCP peers are the handshake peer. Sound for "the proxy does not parse a client-supplied PROXY header".

16. **DoT material** (`pfsense_dot.py`). `ET.parse` of the config path; missing or bad XML becomes `DotConfigError` and DoT stays off. CA chain stops on a repeated `caref` (`:55`). Cert and key are written `0600` via `O_EXCL` in a `TemporaryDirectory` and the directory is gone before `server_context` returns, including when `load_cert_chain` raises. The passphrase callback raises rather than prompting. The PEM bytes stay in `DotSettings` for the process lifetime. Lock race: candidate 16. I am assuming `xml.etree.ElementTree` does not expand entities; I did not re-check the CPython version on this box (not checked).

17. **Privilege drop and import.** `setgroups([])`, `setgid`, `setuid`, in that order (`:153`). Unknown user or an `OSError` exits 1 before listen (`:723` looks up the user first; drop is after bind). Listen sockets are bound as the starting user, then the module is imported (`:736`). Service path passes `--user unbound`. Omitted `--user`: candidate 15. `install` refuses a second call (`unbound_shim.py:440`). `sys.path` and builtins are restored on `uninstall`; the chdir is not. One process, one boot. Sound for the order the comments claim.

18. **`stop` / `deinit` / rc.** Servers and UDP transports are closed, the observer path is unlinked, then only `_tasks` (UDP) are cancelled. TCP handlers are left to notice a closed writer, except when they are inside upstream `drain()` (candidate 5). `deinit` joins are candidate 17. A second live process and the path unlink are candidate 11.

19. **Tests named by the pre-walk.** `test_connection_limits.py` forces the cap with `max_tcp_clients=2` and checks unread close, slot reuse, and the handshake holding a slot. `test_hostile.py` times pointer bombs and asserts the UDP cap with `max_udp_inflight=4` and a silent upstream; the `sleep(0.01)` waits for replies, and the assertion is the count, so a broken cap fails the test. `test_upstream_observer.py` checks the report caps, one warning, mode `0600` after `serve_observer` returns (not during the bind/chmod window), and replacement of a dead socket. `hang_guard.py` bounds tests, not the daemon. I did not re-read `test_privilege_drop.py`, `test_listen_errors.py`, `test_no_module.py`, `test_dnswire.py`, `test_unbound_clause_shape.py`, or the PHPUnit lifecycle files beyond the rc script and the config-lock comment.

## Outside my area

- `storeQueryInCache` in the shim always returns true and stores nothing (`unbound_shim.py:110`). SafeSearch still plants `MODULE_RESTART_NEXT` and the proxy chases. I did not chase what Unbound's real cache would have changed.
- A second SafeSearch restart becomes SERVFAIL because the proxy chases only once. That is a behavior limit, and I stopped once the bound was clear.

## Not checked

- Unbound's replies for non-QUERY opcodes on the PROXYv2 port.
- Wall time of a real DNSBL rebuild under load, and the umask of the `daemon(8)` child.
- Whether `write_config` replaces `config.xml` by rename.
- Ownership of `/var/unbound` on a pfSense install.
- Entity handling in this interpreter's `xml.etree.ElementTree`.
- The bodies of `test_privilege_drop.py`, `test_listen_errors.py`, `test_no_module.py`, `test_dnswire.py`, `test_unbound_clause_shape.py`, and the PHPUnit DNS-proxy lifecycle tests.
- FreeBSD max unix-datagram size (the observer parse is bounded by whatever the kernel will deliver; I did not look up the sysctl).
