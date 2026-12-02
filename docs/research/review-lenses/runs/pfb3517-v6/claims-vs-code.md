# Lens `claims-vs-code`, pfBlockerNG#3517 at `8ce115ea`

Pre-walk: used the existing file; no subagent launched. Nothing was run from the checkout (no private copy made);
three standard-library behaviours were confirmed with a one-line interpreter call outside it.

Paths below are relative to the checkout. `P/` = `src/usr/local/pkg/pfblockerng/`, `D/` = `P/dns_proxy/`,
`T/` = `tests/dns_proxy/`.

## 1. Candidates

| # | Reach | Confidence | Where | What is wrong | Scenario | Consequence | Reasoning / what would settle it |
|---|---|---|---|---|---|---|---|
| C1 | default | sure | `D/pfb_dns_proxy.py:18,25-28,687,736`; `P/pfblockerng.inc:4061`; `src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:2873`; PR body "Fixes #3515" | The issue as amended on 2026-10-18 fixes three modes, a pfB-DNS tab of its own and a toggle independent of DNSBL. The Python side ships `--no-module` ("pfB-DNS with DNSBL off") with 12 tests plus 3 integration tests, but the rc generator never passes it (no `--no-module` anywhere outside `dns_proxy/`), the checkbox is still on the DNSBL page, and there is no pfB-DNS tab. The PR body describes the older design (checkbox below Group Policy, restore on "disabling DNSBL") and never mentions `--no-module`. | Enable the proxy with DNSBL off, as the issue's mode table allows. | The mode "pfB-DNS on, DNSBL off" does not exist in the product; the issue's two verification bullets for it (tab render, "Unbound loads no Python module, no DNSBL decision") cannot pass. The PR closes an issue it does not deliver, and ships a code path only tests can reach. | Grep for `no-module`, `no_module`, `pfB-DNS` over `src/` outside `dns_proxy/` returns nothing. The smoke file has no test for that mode either. |
| C2 | default | sure (by reading) | `D/pfb_dns_proxy.py:643-659`, comment at `:657`; docstring `:15` | The comment says "a connection Unbound closed while idle gets one fresh try, nothing else does". The code retries after **any** failure on a reused connection, a timeout included. `--timeout` is documented as "wait for Unbound before answering SERVFAIL (default 5)". | A DoT or TCP client keeps its connection (Android Private DNS does). Its second or later query takes Unbound longer than 5 s. | The query is sent to Unbound twice (two rows in Unbound's query log, two resolutions), and the client waits up to 5 s + connect 5 s + length 5 s + body 5 s before the SERVFAIL, not 5 s. | `reused` is true for every query after the first; `except (OSError, IncompleteReadError, TimeoutError)` does not tell a closed connection from a slow one. No test covers a timeout on a reused connection (`T/test_hostile.py:279` covers only the closed one). |
| C3 | latent | sure | `D/pfsense_dot.py:45-47`; `D/pfb_dns_proxy.py:696-704`; claims at `D/pfb_dns_proxy.py:44-46`, PR "A DoT configuration error keeps the plain listeners up" | `base64.b64decode(str, validate=True)` raises plain `ValueError` for non-ASCII text, which `except binascii.Error` does not catch. `_dot_setup` catches only `DotConfigError`, and `main` only `DropError`/`ListenError`. | `<crt>` or `<prv>` of the Resolver's certificate holds one non-ASCII character (a damaged or hand-edited config.xml). | The proxy dies with a traceback before it binds anything; `daemon -R 5` relaunches it every 5 s; LAN DNS is down, which is exactly what the docstring says must not happen for an unusable certificate. | Confirmed: `base64.b64decode('éééé', validate=True)` raises `ValueError: string argument should contain only ASCII characters`. |
| C4 | latent | likely | `D/pfsense_dot.py:102-109` | The temporary directory and the two PEM writes sit outside the `try` that turns `OSError` into `DotConfigError`. | `/tmp` is full, read-only or missing when the proxy starts with `--dot`. | Same as C3: traceback, relaunch loop, plain DNS down, although DoT is the only part that failed. | `OSError` from `TemporaryDirectory()`, `os.open` or `handle.write` propagates through `_dot_setup` unchanged. |
| C5 | supported | suspicion | `D/pfb_dns_proxy.py:38-39` ("It exits 1 only when no address binds UDP+TCP"), PR "the proxy exits only when no plain address binds"; `:736`, `:765-771`; `P/pfblockerng.sh:424-428`; `P/pfblockerng.inc:10003,21965` | A failed module boot is a third way out, and an uncaught one (traceback, status 1). `main` catches nothing from `boot()`. | `/var/unbound/pfb_unbound.py` is absent or `init_standard()` returns false while the moved-Resolver snapshot is still set, for example after `dnsbl_cache teardown` on a DNSBL disable whose restore was abandoned, followed by a proxy restart or a reboot. | Relaunch loop every 5 s with the Resolver on loopback 5354: no DNS for the LAN. The universal in both texts is false in any case. | Settle by reading when `pfblockerng.inc:10003` and `:21965` run relative to `pfb_dns_proxy_saved()`. The rc script starts on the snapshot alone and always asks for the module. |
| C6 | supported | sure | `D/pfb_dns_proxy.py:21-22`, `:149-153`; `T/test_privilege_drop.py:1-4,246` | The docstring says "supplementary groups, group and user are set to NAME's". The code runs `os.setgroups([])`: the supplementary groups are cleared, not set to the user's. The test asserts `"Groups": []`. `drop_privileges` also says root-to-root "changes nothing", but it clears root's groups. | `--user NAME` where NAME reaches a file only through a supplementary group. | The module, running as NAME, cannot open that file although the documentation says it runs with NAME's groups. On pfSense `unbound` has no such group today, so the effect is the wrong statement. | Read of the three calls; `os.initgroups` is not used. |
| C7 | default | sure | PR body ("relays each raw upstream response"), `D/pfb_dns_proxy.py:32`, `:267-269`, `:291`; `D/pfb_upstream_observer.py:84-90` | The observer does not relay the raw response. It sends client, qname, qtype, header flags and EDNS options. The proxy hands the module a `DnsMsg` with empty answer, authority and additional sections and calls it "the raw response". | Any module code that reads the response's records in `inplace_cb_query_response`. | Nothing today (the module reads `rep.flags` and the options only, `P/pfb_unbound.py:3918-3940`). A later module change that looks at the records sees an empty reply in proxy mode and a full one inside Unbound. | The observer's own docstring says "It relays the facts and nothing else", which contradicts the PR body and the proxy docstring. |
| C8 | supported | likely | `D/pfb_dns_proxy.py:95-97`, `:277-286`; `D/pfb_upstream_observer.py:91-94` | The comment says 4 KiB is "more than an upstream UDP reply holds". Upstream replies also arrive over TCP and DoT (pfSense's "Use SSL/TLS for outgoing DNS Queries"), up to 64 KiB, and a report with more than 8 options or one larger option is dropped whole, not trimmed. The observer also swallows every `OSError` without a line. | An upstream reply with a large or many EDNS options next to the EDE; or a JSON report larger than the AF_UNIX datagram limit; or a socket Unbound may not write to. | The upstream block is not logged. The proxy warns once for the first malformed report and never again; the observer never warns. Upstream-block logging can be off for good with nothing in any log. | The FreeBSD datagram limit (`net.local.dgram.maxdgram`) rests on memory and was not looked up. Settle with a report built at the limits against a real socket on FreeBSD. |
| C9 | supported | likely | PR "Known limits"; `D/pfb_dns_proxy.py:347-352`, `:360-363`, `:567-573` | The known limits name only the `refuse` case (block answers reach a refused client). A client the Resolver **denies** (drops) now gets SERVFAIL after 5 s, holds one of the 512 UDP slots for those 5 s, and costs one warning line per query in `dns_proxy.log`, which the PR says is never rotated. | A Resolver access list with action Deny, and a denied host that keeps querying (about 100 queries a second fills the 512 slots). | Denied clients are answered where Unbound was silent; the log grows without bound on `/var/log`; at 512 in flight every other client's UDP queries are dropped. None of it is disclosed. | Unbound sends nothing for `deny`, so `_forward_udp` returns `None` after the timeout. No test uses `deny` (`T/test_integration_unbound.py:83-85` uses `refuse`). |
| C10 | default | sure (by reading) | `D/unbound_shim.py:7-10`; `D/pfb_dns_proxy.py:411-413`; `P/pfb_unbound.py:3849-3874`, `:7680-7690`; PR body | In proxy mode the `reply_cache` and `reply_local` callbacks never fire, so every forwarded answer is logged through the module's MODDONE pass as `reply`. The shim docstring says so; the PR body says only that the module runs unchanged and lists no such difference under "Known limits". | Reply logging on, proxy on, a name Unbound answers from its cache or from a host override. | `dns_reply.log` never shows `cache` or `local` rows again, and the TTL column is Unbound's remaining TTL. Anything that reads the type column (reports, the widget) changes meaning. | Follows from `Frontend._send` firing only `reply` or `reply_servfail`. |
| C11 | default | likely | `D/pfb_dns_proxy.py:207-208` | "UDP datagrams wait in the socket until serve_listeners() reads them, so none is lost while the module boots." The socket buffer is finite and the boot loads every DNSBL list. | A proxy restart with large lists on a busy LAN. | Queries beyond the buffer are lost, and the ones kept are answered after their clients gave up: a burst of stale lookups goes to Unbound when the boot ends. | The claim is a universal; the kernel buffer (about 42 KB by default on FreeBSD, from memory) bounds it. |
| C12 | hostile | sure | `D/dnswire.py:201-202` | "A pointer must point strictly backwards, so a loop is impossible by construction." A pointer may point back at a label that runs forward into the same pointer; the read then loops. | Name `\x09aaaaaaaaa` at offset 12 followed by a pointer to 12. | No hang: each turn adds a label and the 255-octet cap ends it after at most 127 turns. The statement is false and names the wrong guard; anyone who removes the length cap in reliance on it gets an endless loop. | `target >= cur` compares with the pointer's own offset only. |
| C13 | latent | sure | `D/pfb_dns_proxy.py:27` ("silence is a SERVFAIL, as in the module mode"); `:337-338` | For a non-QUERY opcode the packet is forwarded before every check, and silence from Unbound drops it: no SERVFAIL. | A NOTIFY or UPDATE packet while Unbound does not answer. | The client gets nothing, where the docstring promises SERVFAIL. | `return await forward(wire)` returns `None` straight to the caller. |
| C14 | latent | sure | `D/pfb_dns_proxy.py:200-226`, `:673`; docstring `:37-39` | "one that cannot be bound ... is logged as a warning and skipped" holds only for `OSError`. `--port 70000` raises `OverflowError`, which `bind` re-raises: traceback instead of "exits 1 with the reason". For a name-resolution failure `os.strerror()` gets a negative EAI code and prints "Unknown error -2", so the message does not "say why". `--upstream` is validated at parse time, `--port` is not. | A bad `--port`; a `--listen` value that is not an address. | A crash with a traceback, or a warning with no usable reason. PHP validates both today. | Confirmed both behaviours with a one-line interpreter call. |
| C15 | default | sure | `T/test_frontend_e2e.py:95-99` | The test name says the block answer "clears rd". The code copies RD from the query (`D/pfb_dns_proxy.py:258`); the test only sends `rd=False`. | Reading the test name as the contract. | A wrong statement about behaviour; RD set is never asserted to be echoed in a block answer by this test. | `_answer` uses `query.flags & (RD or CD)`. |
| C16 | default | likely | `T/test_listen_errors.py:39-43,99-102`; `T/test_privilege_drop.py:34-36,206,254`; PR "Every step ... has a red→green proof" | Every unbindable address in the tests fails at the TCP bind. The branch where TCP binds and UDP does not (`D/pfb_dns_proxy.py:216-219`) has no test. The two real privilege-drop tests are skipped unless pytest runs as root. | A regression that leaks the TCP socket or serves TCP alone when the UDP bind fails; a CI that runs unprivileged. | The docstring claims about a skipped address and about the real drop rest on untested or skipped code. | Whether CI runs these as root was not checked. |
| C17 | default | suspicion | PR body "Evidence" | The gates run is quoted at `7d2b3b7fa` and the bot findings at `30aab4ad1`; the reviewed head is `8ce115ea`. Together with C1 (the body describes an older design) the evidence looks older than the head. | n/a | The stated verification may not cover the code under review. | The snapshot has no history; settle by asking for a gates run at the head. Run ids are not in the repository. |
| C18 | latent | suspicion, outside lens | `D/pfb_dns_proxy.py:256-260` | `_answer` keeps only AA from `msg.rep.flags`; the rcode bits of a message the module changed are dropped. Unbound encodes `rep->flags` whole. | A module pass that edits an NXDOMAIN reply and leaves `return_rcode` at 0. | The client gets NOERROR where Unbound would send NXDOMAIN. | No such module path found today. |

## 2. Inventory

`H` holds, `F` false or incomplete (candidate), `A` assumed, `U` unexamined. `²` = second look taken.

### PR body

| Statement | Verdict | Reason |
|---|---|---|
| "Fixes #3515" | F (C1) | amended issue not delivered |
| Checkbox directly below Group Policy; help text | H | `pfblockerng_dnsbl.php:2873`; conflicts with the issue, see C1 |
| Standard library only, launched through `pfb_python.sh` ² | H | every import in the 6 files enumerated; rc line `pfblockerng.inc:4061` |
| Runs shipped `pfb_unbound.py` unchanged with its file channels | A | import by path in `unbound_shim.install`; byte identity to `devel` not checkable in a single-commit snapshot |
| TCP and DoT capped, cap before handshake, handshake timeout ² | H | `_tcp_client:523` before `start_tls:536`; server started without `ssl=`; tests at `test_connection_limits.py:316-376` are real |
| Passphrase key refused, no prompt ² | H | the callback raises `DotConfigError`, which passes through `load_cert_chain` and is caught in `_dot_setup`. The pre-walk's "likely defect" (item 8) does not hold |
| Binds, drops to `unbound`, boots ² | H | order in `serve:723-736`; rc passes `--user unbound` |
| Unbindable address skipped; exits only when no plain address binds | F (C3, C4, C5, C14) | other exits exist |
| DoT configuration error keeps plain listeners up | F (C3, C4) | holds for `DotConfigError` only |
| Module gating in both PHP places | U | PHP, out of scope |
| Resolver move, restore, refusal, lock bullets | U | PHP, out of scope |
| Service: `daemon(8)`, pidfiles, log path | H | `pfblockerng.inc:4061` |
| Listens at the Listen Port on saved addresses plus loopback, saved DoT ² | H | `pfb_dns_proxy_service()`, `pfb_dns_proxy_listen()` |
| "Unbound never relays upstream EDE and forces RA=1/AA=0" | A | third-party claim; AA is set on Unbound's local-data answers, so it is true of upstream-derived replies only; the integration test at `test_integration_unbound.py:655` backs the upstream case |
| Observer "relays each raw upstream response" | F (C7) | |
| "0600 Unix socket" ² | H | `chmod` after `bind`; before it the mode comes from the umask, which leaves no write bit for others unless the umask is 0 |
| Upstream-block logging "attributed to the real client" | A | rests on pythonmod's `query_reply.addr` being the PROXYv2 client; not looked up; the smoke test claims it |
| DNS Redirect, runtime predicates | U | PHP |
| Gates PASS at `7d2b3b7fa`; 7-model review; bot findings fixed | F/U (C17) | not at the head; not reproducible from the repository |
| Smoke "16 passed" and its nine bullets | A | 16 `def test_` in `tests/smoke/test_smoke_dns_proxy.py`, names match the bullets; bodies not read; run ids not in the repository |
| Known limit: DNSBL before the ACL | F (C9) | true for `refuse`; `deny` undisclosed |
| Known limits: HA, edits, addresses, apply/restart, Services row | U | PHP |
| "`dns_proxy.log` is not rotated" | A | no rotation found by the scout; relevant to C9 |
| Sizes: about 1,870 and 5,360 lines; 19 test files | H | recounted: 1,868 and 5,365; 209 tests |

### `pfb_dns_proxy.py`

| Statement | Verdict | Reason |
|---|---|---|
| `:1` and `:671` "issue #3512" | F (minor) | the shipped feature is #3515; stale reference |
| `:3-4` Unbound's cache, access control, query log see the client | A | PROXYv2 header built at `:531`, `:580`; Docker integration tests assert it |
| `:9-19` option table and defaults ² | H | `parse_args`; `--user` default keeps root |
| `:15` `--timeout` | F (C2) | TCP path waits longer |
| `:21-23` `--user` paragraph | F (C6) for the groups; rest H ² | lookup before bind; `''` gives `KeyError` then `DropError` |
| `:25-28` `--no-module` paragraph | H except C13; unreachable in product (C1) ² | `resolve:347-352`, `serve:736,745` |
| `:30-35` upstream-block paragraph | F (C7) for "RAW"; "one error line" H | `serve:746-749` catches `OSError` |
| `:37-39` listen paragraph | F (C5, C14) | |
| `:41-46` DoT paragraph | F (C3, C4); TLS 1.2+, 853 fallback, `enablessl` not read: H ² | `pfsense_dot.py` |
| `:48-50` limits ² | H | 128, 512, 10 s; one line per burst resets only when no client is left |
| `:52` "Python 3.11+" | H | `StreamWriter.start_tls` and builtin `TimeoutError` need 3.11 |
| `:85` 30 s is Unbound's `tcp-idle-timeout` default | A | from memory (30000 ms) |
| `:88-90` cap comments | H | `_TcpUpstream` opens on first use |
| `:91` asyncio default 60 s | A | from memory |
| `:95-96` report cap comments | F (C8) | |
| `:97` 4 * 255 fits 1024 | H | 1020 |
| `:149-151` `drop_privileges` docstring | F (C6) | |
| `:170-172` `proxy_endpoints` ² | H | read |
| `:204-208` `bind` docstring | F (C11) | |
| `:230-232` `bind_all` | H, with C14 | |
| `:251` `_error` "as Unbound's error_encode builds it" | A | flags match from memory; the FORMERR path echoes no question |
| `:328-333` `resolve` docstring ² | H | header checks precede `parse`; FORMERR built from the header only |
| `:334` responses never answered | H | |
| `:366-367` rcode comment | H | |
| `:385-392` chase docstring | A | an error rcode on the chase is treated as "found nothing"; not followed further |
| `:407` `_send` "the way mesh_send_reply does" | A | from memory of Unbound |
| `:421-423` "exactly as inside Unbound" ² | H for what the module reads | a report without a client gives `""`, which the module maps to 127.0.0.1 as it does for a missing reply list; see C7 |
| `:434-436` `serve_observer` docstring ² | H | "only its owner" is Unbound's user because the rc passes `--user unbound` |
| `:506-507` `_turn_away` | H | |
| `:518-521`, `:534` `_tcp_client` ² | H | no await before `start_tls` on the normal path; reasoning about the event loop order, not run |
| `:614`, `:621` `_forward_udp` | H | |
| `:633`, `:657` `_TcpUpstream` | F (C2) | |
| `:697-698` `_dot_setup` | F (C3, C4) | |
| `:713-721` `serve` docstring ² | H | order read |

### `dnswire.py`, `unbound_shim.py`, `pfsense_dot.py`, `pfb_upstream_observer.py`, `proxyv2.py`

| Statement | Verdict | Reason |
|---|---|---|
| `dnswire:3-5` name and rdata conventions | H | `_expand_rdata`, `encode` |
| `dnswire:59-60` only RFC 1035 types compress names | A | RFC 3597 view; not checked against Unbound |
| `dnswire:77` at most 127 labels | H | (255 - 1) / 2 |
| `dnswire:201-202` no loop by construction | F (C12) | |
| `dnswire:265` trailing bytes ignored; `:269` count pre-check | H | 5 and 11 are the minimum sizes |
| `dnswire:300` owner names only | H | |
| `dnswire:367` five text types | H ² | every RR string in `pfb_unbound.py` is A, AAAA, CNAME, TXT or SOA with a TTL |
| `shim:4-5` mirrors Unbound 1.2x | A | event and state numbers and `PKT_*` match from memory; `sec_status_secure = 4` matches the repo stub's note |
| `shim:7-10` not modelled | H, undisclosed in the PR (C10) | |
| `shim:146` rrsets past the end read `None` | H | |
| `shim:197-198` rrset grouping | A | an RRSIG that precedes the set it covers becomes a set of its own; not compared with Unbound |
| `shim:249-250` `from_message` | H | |
| `shim:438`, `:464` install and uninstall | H | |
| `pfsense_dot:3-6` settings read | H ² | |
| `pfsense_dot:51` chain ends on a gap or loop | H | `seen` set |
| `pfsense_dot:98-99` private files gone "however the load ends" ² | H | context manager; not on SIGKILL |
| `observer:7` "changes nothing"; `:20` "never delayed" ² | H | non-blocking datagram send, every exception contained; one JSON encode and one send per upstream response |
| `observer:18-19` install path and socket name | H | `pfblockerng.sh:404`; constants equal |
| `proxyv2:1,13` | H | fixed 16 bytes plus addresses |

### Test names (209)

All names were read against the code they name; bodies were read for `test_listen_errors.py`,
`test_privilege_drop.py`, `test_connection_limits.py:180-380`, `test_unbound_clause_shape.py`, and the fixtures of
`test_integration_unbound.py` and `conftest.py`. Verdicts: F for `test_frontend_e2e.py:95` (C15); gaps in C16; the
rest of the bodies read are H (they assert observable output, counts and exact log lines). The bodies of
`test_hostile.py`, `test_dnswire.py`, `test_dot.py`, `test_no_module.py`, `test_proxyv2.py`, `test_safesearch.py`,
`test_unbound_shim.py`, `test_upstream_observer.py` and the rest of `test_frontend_e2e.py` and
`test_integration_unbound.py` are U (names only). The two constant tests
(`test_connection_limits.py:245,356`) pin a value and nothing else; their docstring says so.

## 3. Outside my lens

- The TCP cap is one global count of 128; one host holding 128 connections that each send a query every 29 s shuts
  out every other TCP and DoT client.
- `Frontend.stop()` cancels UDP tasks but does not wait for TCP handler tasks.

## Not checked

- PHP, rc and UI statements of the PR body (marked U): out of scope for this review.
- Unbound facts held from memory, not looked up: `tcp-idle-timeout` default, `error_encode` and `mesh_send_reply`
  behaviour, pythonmod's `query_reply.addr` under PROXYv2, the FreeBSD AF_UNIX datagram and UDP buffer limits.
- Whether the gates and CI run the privilege-drop tests as root.
- The smoke test bodies and every run id in "Evidence".
- No test was run.
