# Focused review, lens `sibling-parity`, run B

Target: pfBlockerNG PR 3517 (Python part), checkout `pfb-3517` at `8ce115ea`. Files walked in reverse path order,
tests first. Nothing was run; every verdict rests on reading. The pre-walk subagent succeeded; its list was used
only to cross-check (it added row F6 "CA chain" and the FORMERR/EDNS note).

Paths are relative to the checkout. `proxy` = `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py`,
`shim` = `.../dns_proxy/unbound_shim.py`, `wire` = `.../dns_proxy/dnswire.py`,
`observer` = `.../dns_proxy/pfb_upstream_observer.py`, `dot` = `.../dns_proxy/pfsense_dot.py`,
`module` = `src/usr/local/pkg/pfblockerng/pfb_unbound.py`, `inc` = `src/usr/local/pkg/pfblockerng/pfblockerng.inc`.

## 1. Candidates

| # | Reach | Confidence | Where | What is wrong | Scenario | Consequence | Reasoning / what would settle it |
|---|---|---|---|---|---|---|---|
| 1 | supported / hostile | likely | proxy:353-382 (module decides at `MODULE_EVENT_NEW` before anything is forwarded); test only for an allowed name: `tests/dns_proxy/test_integration_unbound.py:291` | Family "host of the module": inside Unbound the access-control check runs before the module chain; in the proxy the module answers before Unbound is asked, so Unbound's access control never sees module-answered queries. | A client that Unbound's `access-control` refuses (or drops) asks for a listed name, a noAAAA name, a SafeSearch name. | It gets the DNSBL answer (VIP / null / NXDOMAIN), the NODATA, or the SafeSearch address instead of REFUSED, and a `dnsbl.log` row plus counters are written for it. For a SafeSearch CNAME name the refused original reply (rcode 5) still reaches `safesearch_cname_redirect`, the chase is refused too, and the baked address is served. A refused client can also probe which names are listed. | The only refusal path is Unbound's reply to a forwarded query (`resolve` relays it). `test_client_in_a_refused_subnet_gets_refused_through_the_proxy` asks only `ALLOWED`. Settle: the same test with `BLOCKED`. Related: a relayed REFUSED fires the `reply` callback and the MODDONE log row (pinned by `test_frontend_e2e.py:236`), so refused clients now appear in `dns_reply.log` and the query counter; inside Unbound they never reach the module. |
| 2 | supported | likely | proxy:353-360 | Same family: inside Unbound, local-zone / local-data answers (pfSense Host Overrides, DHCP registrations, domain overrides) are given before the module chain runs; in the proxy the module runs first. | A Host Override exists for a name that a feed, a TLD block, a regex rule, noAAAA or SafeSearch also matches. | Before: the override answered. With the proxy: the client gets the block answer (or the SafeSearch / NODATA answer); the override is ignored. | Order in Unbound (local zones, then cache, then modules) is from memory of `daemon/worker.c`; the shim docstring itself says the local callback "fires only inside Unbound". Settle: Docker test with `local-data` for `blocked.example.`. |
| 3 | default | sure (mechanism), likely (consequence) | shim:7-10, 103-107; proxy:411-413; module:3835-3888, 3480-3516 | Family "inplace callback kinds" (`reply`, `reply_cache`, `reply_local`, `reply_servfail`, `query_response`): all five are registered, only `reply`, `reply_servfail` and `query_response` are ever fired. | Any query Unbound answers from its cache or from local data. | The module logs it through the MODDONE pass as type `reply`; rows of type `cache` and `local` are never written in proxy mode, so `dns_reply.log`, and any report that separates cached / local answers, shows every answer as a fresh reply. The `cache` branch of `get_details_reply` (TTL as timestamp) is dead in this mode. | The shim docstring states the reason for not firing, not for the changed log content. Also: when Unbound is silent the module gets no MODDONE at all (proxy:361-363), only the servfail callback; inside Unbound the module gets MODDONE then the servfail callback. |
| 4 | default | likely | wire:35-57 (`_TYPE_NAMES`), shim:183-189 (`qtype_str`, `qclass_str`), shim:219 (`rk.type_str`) | Family "type / class names the module is shown": the table has 21 types; Unbound's own table knows every assigned type. Class is `IN` or `CLASSn`. | A client asks NAPTR, CAA, TLSA, SSHFP, HINFO, SPF, LOC, URI...; or class CH (`version.bind`). | The module's `dns_reply.log` / `dnsbl.log` type column says `TYPE35`, `TYPE257`... where the same module inside Unbound logs `NAPTR`, `CAA`; class `CLASS3` instead of `CH`. Anything keyed on those strings (filters, reports, alerts) stops matching. | The module's comparisons (`A`, `AAAA`, `CNAME`, `DS`, `DNSKEY`, `PTR`, `SOA`, `NS`, `NSEC3`) are all in the table, so decisions hold; only the unlisted names differ. Settle: compare with `sldns_rr_descript` names. |
| 5 | default | sure | proxy:337-338 | Family "query paths in `resolve`" (non-QUERY opcode / no module / module): the opcode path returns `await forward(wire)` as is. | NOTIFY, UPDATE, STATUS or any opcode != 0 while Unbound is silent or down; also such a packet with any `qdcount` and any number of records. | The client gets nothing (no SERVFAIL, no warning line), while both sibling paths answer SERVFAIL and warn. The path also skips the `qdcount != 1` and `MAX_QUERY_RRS` checks and is never parsed, logged or shown to the module. Over TCP the client waits on an open connection. | proxy:349-351 and 361-363 handle `None`; this path does not. The docstring's "silence is a SERVFAIL" does not hold here. |
| 6 | supported | sure | proxy:642-659 | Family "failures of the upstream TCP exchange": the comment says only "a connection Unbound closed while idle gets one fresh try, nothing else does", but the retry condition is `reused`, whatever the failure was. | Second or later query on one TCP / DoT client connection; Unbound accepts the query and does not answer in time (slow recursion). | The read times out, the connection is closed, and the same query is sent again on a new connection and waited for again: the client waits 2 x `--timeout` (and Unbound resolves the query twice) where the first query on a connection, and every UDP query, waits once. | `except (OSError, IncompleteReadError, TimeoutError)` then `if not reused: return None`, else loop. Only `test_hostile.py:279` (closed while idle) is pinned. |
| 7 | supported | likely | proxy:646-654 vs proxy:613-629 | Family "upstream forwarders": UDP bounds the whole exchange with one `timeout`; TCP applies `timeout` separately to connect, to the 2-byte length and to the body, and `drain()` has none. | Unbound slow or stalled, client on TCP / DoT. | "--timeout SECONDS wait for Unbound before answering SERVFAIL" is up to 3 x that per attempt on TCP/DoT (6 x with candidate 6), and unbounded while `drain()` blocks on a full send buffer. | Reading only. |
| 8 | latent | suspicion | proxy:604-606 vs proxy:653-654 | Same family: the UDP forwarder accepts only a reply whose id matches; the TCP forwarder takes the next framed message whatever its id. | Unbound (or anything on the upstream port) sends a frame that is not the answer to the pending query. | The TCP / DoT client is handed a reply with another id; in module mode it is parsed and run through MODDONE as if it answered this query. | Today a timed-out connection is closed, so a late answer cannot arrive on it; nothing else prevents a mismatch. No test covers TCP (the id tests in `test_hostile.py:374-395` are UDP only). |
| 9 | default | likely | proxy:350, 362 (`no reply from Unbound`), 378 (`traceback.format_exc()` per failed query), 468, shim:355, 367; `inc`:3566, 4061 | Family "log lines for a repeated condition": overload is one line per burst (proxy:508, 568), a malformed report is warned once (proxy:427), but these are written for every query. | Unbound is restarting (every Resolver reload) or down, or returns a reply `dnswire` rejects; clients keep asking. | One warning line per query (a multi-line traceback per query for a reply that does not parse) into `/var/log/pfblockerng/dns_proxy.log`, which `daemon -o` appends to; the only two references to that file in `src/` are its constant and that `-o`, so nothing in the checkout trims or rotates it. `/var/log` fills. | grep `dns_proxy.log\|PFB_DNS_PROXY_LOG` in `src/`: `inc`:3566 and 4031 only. Settle: check whether the line-cap trim list covers the file by another name. |
| 10 | default | likely | proxy:18, 25-28, 687, 736; `inc`:4027-4061 | Family "proxy modes" (`module`, `--no-module`): the mode is in the docstring, the parser, `serve()` and three test files, but the one place that starts the proxy never passes it. | pfB-DNS on with DNSBL off, which the docstring names as the mode's use. | The launcher always starts the proxy in module mode: `pfb_unbound.py` is booted from `/var/unbound` although DNSBL is off (or the boot fails if its files are not there, and `daemon -R 5` relaunches every 5 s with DNS down). The tested forwarding-only mode is unreachable. | grep `no-module\|no_module` over `src/` outside `dns_proxy/`, `tests/php`, `scripts`: no hit. Settle: confirm no other launcher exists (I read only `pfb_dns_proxy_service()`). |
| 11 | supported | likely | proxy:384-404; module:7309-7374 | Family "who chases the SafeSearch CNAME" (Unbound's iterator / the proxy): the proxy keeps only the answer records of the chase reply; its rcode, TC bit and authority section are dropped. | (a) target is NXDOMAIN or SERVFAIL and no baked address exists for the type; (b) the chase goes over UDP and the reply is truncated. | (a) the client gets NOERROR with a lone CNAME (pinned for NODATA by `test_safesearch.py:218`), where the iterator's combined answer carries the target's NXDOMAIN / SERVFAIL; (b) a truncated chase counts as "no address", so the baked address is served although the target resolves. | proxy:401-402. Settle: test (a) with `nx-target` and an empty baked pair. |
| 12 | latent | sure (Linux), n/a (FreeBSD) | proxy:210-219 | Family "the two sockets of one listener": TCP comes from `socket.create_server`, which sets `SO_REUSEADDR` and, for `AF_INET6`, `IPV6_V6ONLY`; the UDP socket is a bare `socket()` + `bind()` with neither. | `--listen ::` together with `--listen 0.0.0.0` (or any v4 address) on Linux. | The `::` UDP socket is dual-stack and takes the v4 port; the v4 listener's UDP bind fails with EADDRINUSE and the whole v4 address (TCP too) is skipped with a warning; TCP on `::` is v6-only, so v4 clients have no TCP at all. | The launcher never passes a wildcard (`inc`:3966-3970 says why), and FreeBSD defaults to v6only, so this needs a manual start. |
| 13 | latent | suspicion | observer:83-86 vs module:3903-3915 | Family "client address of an upstream response" (module inside Unbound / observer): the module reads `query_reply` and `addr` with `getattr` and falls back to 127.0.0.1; the observer dereferences `reply_list.query_reply.addr` directly. | A mesh state whose first reply entry has no `query_reply` or no `addr`. | Inside Unbound the block is logged against 127.0.0.1; through the observer the report raises, is warned once, and this and every later such block is lost silently. | Whether pythonmod can hand such an entry is not checked. |
| 14 | supported | suspicion (rests on memory) | observer:91-94; proxy:95-97, 445-452 | Family "platforms" (tests on Linux, runtime on FreeBSD): the proxy's caps allow 8 options of 4 KiB each in one report, and nothing sizes the socket buffer; the observer swallows every `OSError`. | FreeBSD: `net.local.dgram.maxdgram` (2048 on 13.x) and `net.local.dgram.recvspace` (4096) are far below Linux's defaults; a burst of upstream responses, or one large option. | Reports are dropped in the kernel (ENOBUFS / EMSGSIZE), the observer says nothing by design, and upstream-block rows are missing from `dnsbl.log` under load, on the platform only. The observer reports every upstream response, not only blocks, so bursts are the normal case. | Sysctl values from memory. Settle: read them on a pfSense box and send 100 reports back to back. |
| 15 | supported | sure (gap) | `tests/dns_proxy/*`; proxy:210 | Obligation 5, family "address families": every socket-level test binds 127.0.0.x. The `AF_INET6` branch of `bind()`, a UDP `addr` 4-tuple, `--listen ::1` (the docstring's own example) and an IPv6 client's PROXYv2 header against a real Unbound (`do-ip6: no` in `test_integration_unbound.py:83`) are never exercised. | The launcher passes every configured IPv6 address (`inc`:3984-3986) and Unbound is reached at `127.0.0.1` only, so an IPv6 client's header is an INET6 header on an IPv4 transport. | A defect on the IPv6 path (bind, header family, Unbound refusing the mixed-family header) reaches users untested. | `grep "::1" tests/dns_proxy` hits only pure-function tests and the clause-shape test. |
| 16 | supported | sure (gap) | `tests/dns_proxy/test_frontend_e2e.py:456`, `test_hostile.py:179, 374-395` | Obligation 5, family "upstream forwarders": silence, a wrong-id reply and descriptor exhaustion are pinned for the UDP forwarder only; the TCP forwarder has only the idle-close reopen test. | TCP / DoT client, Unbound silent, or connect fails. | Candidates 6, 7 and 8 are not caught by any test. | Listed tests read. |
| 17 | supported | sure (gap) | `tests/dns_proxy/test_safesearch.py:199-215`; `test_privilege_drop.py:34`; `test_upstream_observer.py:238-265` | Obligation 5, smaller gaps: baked fallback is tried for four failure kinds on A and one on AAAA; the real privilege-drop tests skip without root while Docker and openssl absence "must fail, not skip"; `MALFORMED` has no case for an empty `qname`, a missing single key, or a `qname` that is not an encodable name (the code does not check that one, see 18). | CI not running as root; AAAA SafeSearch with a failing target. | The drop to `unbound` and AAAA fallbacks can regress with a green run. | Reading only. |
| 18 | hostile (same uid as Unbound) | suspicion | proxy:275-291 | Family "fields of an observer report": `client` is validated as an address, option data as hex, numbers as u16; `qname` is only a non-empty string of at most 1024 characters, never checked as a name. | A report whose `qname` is not a valid presentation name. | `query_info.qname` / `qname_list` raise inside the module's callback; `fire_query_response` logs one error line per report (not once), and a row with an arbitrary string in the name column is written if the module only reads `qname_str` (it does: module:3938). Log injection into `dnsbl.log` by whoever can write the 0600 socket. | The socket is 0600 and owned by `unbound`, so this needs that uid. |
| 19 | supported | suspicion | dot:69-78 vs dot:97-99 | Family "missing entries in config.xml": a `sslcertref` with no `<cert>` is a `DotConfigError`; a `caref` with no `<ca>` ends the chain with no log line. | The certificate's CA entry was deleted, or the chain has an intermediate that is not in config.xml. | DoT is served with an incomplete chain and no line says so; clients that need the intermediate fail the handshake. | The docstring says a missing CA "ends the chain", which states the behaviour, not that it is silent. |
| 20 | latent | likely | proxy:673, 678, 672 vs 689-692 | Family "CLI options": `--upstream` is validated at parse time with a usage error; `--port` (any int), `--timeout` (0, negative, nan) and `--listen` are not. | `--timeout 0` or `--port 70000`. | Every forwarded query is an immediate SERVFAIL, or a traceback (`OverflowError` is not `OSError`, so `bind()` does not turn it into the per-address warning) instead of a usage message. | Reading only. |
| 21 | latent / hostile | suspicion | proxy:245-260 | Family "replies by origin" (relayed from Unbound / built by the proxy): relayed replies carry Unbound's EDNS handling; proxy-built ones echo a fixed OPT (size 1232, DO copied) without looking at the EDNS version, the client's payload size, or TC. | EDNS version 1 query for a listed name; a client without EDNS asking ANY for a listed name is fine, but any module answer larger than the client's buffer is sent whole over UDP. | BADVERS is never returned for module-answered names; an oversized UDP answer is not truncated. | No module answer is large today (one or two address records, one TXT, one SOA). |
| 22 | supported | sure | proxy:21-22, 149-155 (outside lens) | Docstring: "supplementary groups, group and user are set to NAME's". Code: `os.setgroups([])`. | `--user unbound` where `unbound` has supplementary groups. | The process has no supplementary groups, so files reachable only through them are not; the documented contract does not hold. Pinned as `"Groups": []` in `test_privilege_drop.py:249`. | `outside lens`. |

Count: 22.

## 2. Inventory

Obligations: O1 appears in every enumeration; O2 does every job its siblings do; O3 what one gets, all get;
O4 shared interface means the same; O5 tested alike.

### F1. Client transports: UDP, TCP, DoT
Enumerations: `serve_listeners` (proxy:470), `bind(udp=)`, docstring, `serve()` log line, tests
(`test_connection_limits.py` fixture `listener`, `test_no_module.py`, `test_integration_unbound.py`).

| Job | UDP | TCP | DoT | Verdict |
|---|---|---|---|---|
| Client address to module and PROXYv2 | `proxy_endpoints(addr, sockname)` proxy:578 | proxy:530 | same handler | holds (one helper; read) |
| Cap | 512 in flight, drop, one line per flood (proxy:567) | 128, close unread, one line per burst (proxy:523) | same handler, before the handshake | holds; stated in docstring |
| Flag reset | in flight == 0 | no clients | same | holds, same shape |
| Idle / stall | none needed | 30 s read, 30 s drain | plus 10 s handshake | holds |
| Unhandled exception in `resolve` | `_task_done` logs one line | only `OSError` caught; anything else escapes to asyncio's handler | same | differs; no reachable trigger found, not filed |
| Tested | yes | yes | yes for caps, idle, handshake, forward, block; chase and upstream block not (shared code) | holds except candidates 15, 16 |

### F2. Upstream forwarders: `_forward_udp`, `_TcpUpstream` (and the test doubles)
| Job | UDP | TCP | Verdict |
|---|---|---|---|
| Timeout | one for the exchange | per step, drain untimed | candidate 7 |
| Retry | none | on any failure of a reused connection | candidate 6 |
| Reply belongs to query | id checked | not checked | candidate 8 |
| Failure to open | `None`, caller warns | `None` | holds |
| Tested | silence, wrong id, EMFILE | idle close only | candidate 16 |

### F3. Query paths in `resolve`: short/QR drop, non-QUERY opcode, FORMERR, no module, module
| Job | opcode != 0 | no module | module | Verdict |
|---|---|---|---|---|
| Unbound silent | dropped | SERVFAIL + warning | SERVFAIL + warning + servfail callback | candidate 5 |
| Header checks (`qdcount`, record cap) | skipped | applied | applied | candidate 5 |
| Unparseable Unbound reply | relayed | relayed (documented "as it is") | SERVFAIL + traceback per query | stated reason for no module; log volume in candidate 9 |
| FORMERR shape | n/a | header only, no question, no OPT | same | holds; reason stated (proxy:331-332, no amplification), pinned by `test_hostile.py:106` |

### F4. Host of the module: inside Unbound, inside the proxy
Built from the module's use of the injected API (grep of `module` for every qstate / rep / kwargs attribute).

| What Unbound does around the module | Proxy | Verdict |
|---|---|---|
| Access control before modules | none for module answers | candidate 1 |
| Local zones / local data before modules | module first | candidate 2 |
| Cache before modules (`reply_cache` callback) | module runs on every query | candidate 3 (log type); decisions on cached names are stricter, not filed |
| MODDONE after the iterator, also on error | MODDONE only when Unbound replied | candidate 3 note |
| `reply` / `reply_servfail` with `repinfo` | shim:346-355 | holds (read; `get_q_ip_comm` reads `repinfo.addr`) |
| Iterator chases a planted CNAME | `_chase_cname` | candidate 11 |
| `mesh_send_reply` shapes (rcode != 0 bare error, no message SERVFAIL) | `_send` proxy:406-418 | holds, assumed for Unbound's side (from memory of `services/mesh.c`) |
| Injected names | every name in the module's `TYPE_CHECKING` block is in `shim.__all__` (pinned by `test_unbound_shim.py:56`); grep found no other pythonmod name used | holds |
| Attributes read: `qinfo.qname_str/qtype/qtype_str/qname_list`, `mesh_info.reply_list.query_reply.addr/.next`, `return_msg.qinfo/.rep`, `rep.flags/ttl/security/an_numrrsets/rrsets[i].rk.type_str/.entry.data.count/.rr_data`, `return_rcode`, `no_cache_store`, `ext_state`, `edns_opts_back_in_iter` | all present in shim | holds (read both sides) |
| Constants | equal to the repo stub (test); `sec_status_secure` is 4 in stub and shim | assumed: the stub's comment says SWIG omits the sentinel value; not checked against Unbound, and the module never reads the value back |
| Type / class names | short table | candidate 4 |
| Text RR types the module writes: A, AAAA, CNAME, TXT, SOA (module:7301, 7368, 7420, 7453, 7457, 7501, 7636-7645), always `name ttl IN type rdata` | `_TEXT_RDATA` has exactly these | holds |

### F5. Inplace callback kinds: reply, reply_cache, reply_local, reply_servfail, query_response
O1: all five have a registrar and a `callbacks` key. O2: fired: reply, reply_servfail (proxy:411), query_response
(proxy:431); never: reply_cache, reply_local (candidate 3). O4: argument shapes read against the module's
signatures (module:3835-3888, 3918): hold. O5: registration pinned for five, firing for three: follows from O2.

### F6. Proxy modes: module, `--no-module`
O1: docstring, parser, `serve()`, tests yes; launcher no (candidate 10). O2: listeners, DoT, caps, `--user` shared
code: holds. Observer socket only with a module: stated reason. O5: UDP, TCP, DoT, real process, privilege drop
all have a no-module test: holds.

### F7. Listener kinds: plain (UDP+TCP), DoT
Per-address skip with one warning: both (`bind_all`). None bound: plain exits 1, DoT serves on: stated in the
docstring. DoT configuration error: one error line, plain serves: stated. O5: `test_listen_errors.py` covers
both: holds. Two sockets of one listener differ in options: candidate 12.

### F8. Address families: IPv4, IPv6
`proxyv2.header`: four combinations pinned. `proxy_endpoints`: mapped, wildcard and scope cases pinned.
`bind()` family choice and every socket path: IPv4 only in tests (candidate 15). Launcher lists both families.

### F9. Report fields (observer to proxy): client, qname, qtype, flags, opts
Names and types agree on both ends (observer:84-90, proxy:272). Validation: client address, u16 numbers, hex and
size caps hold; qname not checked as a name (candidate 18). Client extraction differs from the module's
(candidate 13). Limits exist on the proxy side only, platform limits below them (candidate 14). Socket name
pinned equal by test.

### F10. Log lines for repeated conditions
Once or per burst: UDP overload, TCP overload, malformed report, observer warning. Per event: no reply from
Unbound, query exception traceback, task failure, callback failure, skipped address (bounded, at start).
Candidate 9.

### F11. `wire` tables: `_TYPE_NAMES`, `_NAME_LAYOUTS`, `_TEXT_RDATA`, shim `RR_TYPE_*`
`_NAME_LAYOUTS` = the RFC 1035 name-bearing types; Unbound compresses only those when it encodes: assumed (from
memory of sldns descriptors), so raw copy of SRV, DNAME, RRSIG rdata matches what the module sees inside
Unbound. Expansion pinned for CNAME, MX, SOA only; NS, PTR and the obsolete types not: minor, in candidate 17's
spirit, not filed separately. `_TYPE_NAMES`: candidate 4. `_TEXT_RDATA`: holds (F4).

### F12. Platforms: Linux (tests, CI), FreeBSD (runtime)
`setgroups([])`: works on both (FreeBSD keeps the egid; from memory): assumed. V6ONLY default: candidate 12.
Unix datagram limits: candidate 14. `/proc` use is test-only. `start_tls` on the Python pfSense ships: not
checked.

### F13. CLI options, config.xml inputs
CLI: candidate 20. config.xml: missing cert / crt / prv / bad base64 raise with the file named; missing CA
silent (candidate 19); `tlsport` falls back to 853 as documented.

### F14. Cleanup members in `Frontend.stop()`
Servers, client writers, UDP transports, observer socket (with unlink), tasks: all closed. Sockets from `bind()`
not yet handed to `serve_listeners` when it raises are not closed; the process exits then. Not filed.

## 3. Outside my lens

- `shim.install()` leaves the working directory changed after `uninstall()` (stated in its docstring).
- The observer sends a datagram for every upstream response, blocks or not; cost on the proxy's event loop.
- A reply over 65535 bytes would raise `struct.error` in the TCP handler, which only catches `OSError`.

## Not checked

- Nothing was executed; no test was run.
- Unbound's behaviour (order of access control, local zones, cache and modules; `mesh_send_reply`; PROXYv2 with an
  INET6 header on an IPv4 socket; type names) is from memory, not from its source.
- FreeBSD sysctl defaults and `setgroups(0)` semantics are from memory.
- `asyncio.StreamWriter.start_tls` behaviour on the exact Python that pfSense ships.
- PHP beyond `pfb_dns_proxy_listen()` and `pfb_dns_proxy_service()`; the rc stop path; the UI.
- Whether another component trims `/var/log/pfblockerng/dns_proxy.log`.
