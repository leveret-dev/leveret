# Cleanup review, run A

Purpose used to judge need: an experimental DNS proxy on the Resolver's client-facing addresses. It answers DNSBL itself, forwards every other query to Unbound behind PROXYv2, caps TCP/DoT, times out the handshake, refuses a passphrase-protected key, binds then drops root, skips an address it cannot bind, and keeps plain DNS up when DoT cannot be served. While forwarding, a small Unbound observer reports raw upstream replies so upstream-block logging still runs. Toggle off leaves today's Unbound module in place. Issue #3515 also states a second mode, pfB-DNS on and DNSBL off, in which the proxy forwards every query and loads no module.

Reach for these findings is `n/a` (they are about what the change carries). The pre-walk was read after the search; leads it got wrong are marked in the inventory.

## Candidates

1. reach `n/a`, confidence `sure`. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:347` (flag at `:687`, branch chosen at `:736`; launcher `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4061`).
   What is wrong: `--no-module` and the whole no-module path are not reached from the process the package starts.
   Scenario: the rc script always execs `pfb_dns_proxy.py` with `--listen`, `--port`, `--upstream`, `--module-dir /var/unbound`, `--user unbound`, and `--dot` only when the saved Resolver had DoT. It never passes `--no-module`. The Resolver is moved only when DNSBL mode is `enabled` and the toggle is on (`pfblockerng.inc:12532`). Nothing else in the tree passes the flag except tests.
   Consequence: remove the flag, the `module is None` branch in `resolve` (`:347-352`), the `module = None if args.no_module` choice (`:736`), the docstring that describes pfB-DNS-without-DNSBL (`:18-28`), `tests/dns_proxy/test_no_module.py` (about 320 lines), the three no-module tests in `tests/dns_proxy/test_integration_unbound.py` (`:383-444`), and the `no_module=True` half of `tests/dns_proxy/test_privilege_drop.py` (`:47`, `:256`). That is one test file plus a short branch. Issue #3515's mode table does ask for this mode; this PR's service does not start it. What would settle a "keep it" reading is a production caller that passes the flag. There isn't one.

2. reach `n/a`, confidence `sure`. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:678`.
   What is wrong: `--timeout` is a parameter every caller leaves at the default.
   Scenario: the rc line above omits `--timeout`. No test passes `--timeout` either; tests that need a short wait construct `Frontend(..., timeout=...)` directly. `serve` then always sees `5.0` from `parse_args`.
   Consequence: delete the argument and the help line (`:15`) and keep the 5 second wait as a constant. A few lines.

3. reach `n/a`, confidence `sure`. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:303` and `:707`.
   What is wrong: four parameters exist only so tests can drive the server in-process.
   Scenario: production `main` calls `serve(parse_args())` (`:767`) and `serve` constructs `Frontend(module, parse_hostport(...), args.timeout)` (`:741`) with no `max_udp_inflight`, `max_tcp_clients`, `stop`, or `on_ready`. Tests pass `max_udp_inflight` / `max_tcp_clients` (`test_hostile.py:155`, `test_no_module.py:178`, `test_connection_limits.py`) and `stop=` / `on_ready=` (`test_frontend_e2e.py:493` and the same pattern in the listen, privilege, observer, no-module, and DoT tests).
   Consequence: drop those four parameters (about 15 lines, including the `on_ready` call at `:752-753`). Tests would patch `MAX_UDP_INFLIGHT` / `MAX_TCP_CLIENTS` and wait on the listening socket or the "listening on" log line. The constants themselves are read on the production path and stay.

4. reach `n/a`, confidence `sure`. `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` (lines cited below).
   What is wrong: the shim builds and injects Unbound surface that `pfb_unbound.py` never reads. Confirmed by searching that file for each name; the TYPE_CHECKING import is not a runtime read.
   Scenario: the proxy boots the shipped module and the module touches only the names it actually uses (RR types, `qname_str` / `qname_list` / `qtype_str`, `DNSMessage` answer/authority/additional, `set_return_msg`, `return_msg.rep` flags / `an_numrrsets` / `rrsets` / `ttl` / `security` writes, mesh `reply_list.query_reply.addr` and `.next`, the five `register_inplace_cb_*` calls, the cache no-ops, the three log functions). The following are written or injected and have no production reader:
   - `PKT_AA`, `PKT_AD`, `PKT_CD`, `PKT_TC` (`:44-49`) and their rows in `_PKT_WIRE` (`:50-51`). Every `DNSMessage(...)` in `pfb_unbound.py` passes `PKT_QR | PKT_RA` or `PKT_QR | PKT_RD | PKT_RA` (`:7300`, `:7367`, `:7418`, `:7452`, `:7456`, `:7500`, `:7632`). `PKT_AD` is injected and used by `tests/dns_proxy/test_unbound_shim.py:328` as "a name nobody had set". `dnswire.TC` (`dnswire.py:17`) is only consumed by that unused `PKT_TC` row.
   - `sec_status_bogus` and `sec_status_secure` (`:67`, `:70`, `__all__` `:416-419`). The module names `sec_status_insecure` and writes `security = 2`; it never names bogus or secure. `sec_status_unchecked` stays: it is the initial value of `reply_info.security` (`:158`).
   - `query_info.qname` (`:174-176`) and `qclass_str` (`:187-189`). The module reads `qname_str`, `qname_list`, and `qtype_str` only. The test named `test_query_info_exposes_what_the_module_reads` asserts both anyway (`test_unbound_shim.py:198-199`).
   - `reply_info.rrset_count` (`:163-165`), `ns_numrrsets` and `ar_numrrsets` (`:159`). The module loops `an_numrrsets` only (`pfb_unbound.py:3529`, `:7259`, `:7280`, `:7538`).
   - `reply_info.authoritative` (`:161`, set again at `:245`). The module never reads it. `_answer` copies the AA wire bit from `rep.flags`, and that bit is set only when `PKT_AA` is set, which the module never does.
   - `DNSMessage.default_ttl` and `.question` (`:261-268`). `set_return_msg` never reads them, and the module never assigns them.
   - `module_env.cfg` and `.worker` (`:322-323`). `register_*` ignores `env`. The module only forwards `env` into those calls.
   - `module_qstate.query_flags` (`:327-329`) and `ReplyAddr.port` / `client_port` (`:292-293`, `:327`). Callers pass `query.flags` or `0` (`pfb_dns_proxy.py:354`, `:289`). Nothing reads either field. `DNSMessage.query_flags` is a different attribute and is read (`:283`).
   - `RRSetData.rr_ttl` (`:131`, written at `:214` and `:224`). No reader in the shim, the module, or the tests. `rep.ttl` is a separate minimum and is read (`pfb_unbound.py:2750`).
   - `RRSetData.rrsig_count` (`:129`, `:215`). The RRSIG-attachment branch must stay: it keeps signatures out of `data.count`, which the module walks. The counter itself is read only by `test_unbound_shim.py:233` and `:302`.
   Consequence: delete those names, fields, and the `_PKT_WIRE` rows, and the assertions in `test_unbound_shim.py` that only exist for them (`:198-199`, `:244`, `:257-262`, `:328-342`, the `rrsig_count` asserts). On the order of 60-80 lines in the shim plus the matching test lines. Do not delete `sec_status_unchecked`, `an_numrrsets`, `rep.ttl`, the RRSIG skip itself, or the five register functions (the module calls those).

5. reach `n/a`, confidence `sure`. `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:22` and `unbound_shim.py:29`.
   What is wrong: the same IANA type numbers are written twice, and nothing checks they stay equal.
   Scenario: `TYPE_A/NS/CNAME/PTR/MX/TXT/AAAA/SRV` in `dnswire.py` and `RR_TYPE_*` for those types in the shim. I compared the literals; the overlapping ones match (shim `RR_TYPE_SIG = 24` and dnswire `TYPE_RRSIG = 46` are different types, correctly). `test_constants_carry_the_values_of_the_repo_stub` locks the shim to `stubs/python/unboundmodule.py`, not to `dnswire`. `TYPE_SRV = 33` (`dnswire.py:31`) is never read inside `dnswire.py`; `_TYPE_NAMES` uses the literal `33`, and only tests mention `dnswire.TYPE_SRV`.
   Consequence: define the shared shim constants from `dnswire` (`RR_TYPE_A = dnswire.TYPE_A`, and the same for the other seven) and use `TYPE_SRV` in `_TYPE_NAMES`. About ten lines. If the two copies diverge, a type the module treats as MX/SRV/NS is a different type on the wire. They do not diverge today.

6. reach `n/a`, confidence `likely`. `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:63`.
   What is wrong: six name layouts for obsolete RFC 1035 types that this process never classifies.
   Scenario: `_NAME_LAYOUTS` entries `3` MD, `4` MF, `7` MB, `8` MG, `9` MR, `14` MINFO. The module's `rr_types` tuple and its `type_str` comparisons are A, AAAA, ANY, CNAME, DNAME, SIG, MX, NS, PTR, SRV, TXT, plus the literals 64 and 65 (`pfb_unbound.py:1800-1813`, and the walks at `:3533`, `:7261`, `:7281`). No test builds those six types. NS, CNAME, SOA, PTR, and MX stay: the module does look at CNAME rdata, and SOA/NS/PTR/MX are in the type set or the text codec.
   Consequence: delete those six layout lines. What would settle it: a MODDONE path that re-encodes a reply still holding one of those rdata names. I did not find the module reading them. A reply the module does not replace is relayed as the original bytes (`pfb_dns_proxy.py:373-374`), so the layout is unused on that path too.

7. reach `n/a`, confidence `sure`. `tests/dns_proxy/test_integration_unbound.py:149` and `tests/dns_proxy/dot_helpers.py:23`.
   What is wrong: the same four-line `free_port` exists twice, and a few fixture literals are copied beside the shared constants module.
   Scenario: `test_integration_unbound.py` already imports `b64`, `cert_element`, `config_xml`, `dot_exchange`, and `make_certificate` from `dot_helpers.py`, and defines `_free_port` as the same body as `dot_helpers.free_port`. `VIP4 = bytes(int(octet) for octet in DNSBL_IPV4.split("."))` is repeated in `test_frontend_e2e.py:35`, `test_integration_unbound.py:53`, `test_no_module.py:38`, `test_safesearch.py:35`, and `test_dot.py:42`. The one-line allowed-name `ZONE` is repeated in `test_hostile.py:37`, `test_connection_limits.py:29`, and `test_dot.py:43`.
   Consequence: import `free_port` and one shared `VIP4` / small `ZONE` from the existing helper modules. About twenty lines.

8. outside lens, confidence `sure`. `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:104` and `pfb_dns_proxy.py:411`.
   What is wrong: `reply_cache` and `reply_local` are registered and never fired.
   Scenario: the module registers both (`pfb_unbound.py:1562`, `:1566`). `fire_reply_callback` is only called with `"reply"` or `"reply_servfail"` (`pfb_dns_proxy.py:411-413`). Those two callbacks call `get_details_reply("cache")` and `get_details_reply("local")` (`pfb_unbound.py:3849`, `:3863`).
   Consequence: a reply Unbound served from cache or from local data is logged, if at all, as a normal reply (`"reply-x"`), not as cache or local. Not pursued further.

9. outside lens, confidence `sure`. `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:158` and `pfb_unbound.py:7307`.
   What is wrong: `rep.security` is written by the module and never read by the proxy.
   Scenario: the module assigns `sec_status_insecure` or `2` (`:7307`, `:7347`, `:7426`, `:7468`, `:7508`, `:7656`). `_answer` (`pfb_dns_proxy.py:256-260`) builds flags from QR, RA, the AA bit, and the query's RD/CD. It does not consult `security`.
   Consequence: the security stamp does not change the packet the client is sent, and it cannot SERVFAIL an unchecked synthesized answer the way Unbound's validator would. Not pursued further.

## Outside my lens

- The PR body puts a DNSBL checkbox on the DNSBL page; issue #3515's later amendment describes an independent pfB-DNS tab. Candidate 1 is the Python that only the amendment needs. I did not try to decide which text wins.

## Not checked

- No tests were run.
- Unbound's pythonmod source, for whether a script that omits `inform_super` fails to load. Assumed it is required.
- Every MODDONE branch, for whether a reply of type MD/MF/MB/MG/MR/MINFO is re-encoded. Candidate 6 stays a suspicion on that point.
- PHP other than the service command (`pfblockerng.inc:4061`), the proxy-on gate (`:12532`), the module-vs-observer choice (`:9871-9875`), and the config key (`pfblockerng_extra.inc:1407`). UI, restore, and the widget were not reviewed.
- Line-by-line reading of test bodies other than the no-module sections, the shim tests around the extra surface, the UDP cap test, the connection-limit header, and the clause-shape header. Names and helpers in those files were searched.

## Pre-walk leads that do not hold

- `rr_from_text` is not test-only. `DNSMessage.set_return_msg` calls it.
- `ensure_stderr_sink` is not test-only. `boot` calls it.
- `labels_to_text` / `_label_text` / `name_from_rdata` are one name codec, not three.
- `make_opt` has no twin in the shim.
- `_unmapped` is part of `proxy_endpoints`, not a second address helper.
- `parse_hostport` has no twin in `pfsense_dot.py`.
- `_TcpUpstream` and `_forward_udp` are the two stated transports.
- `_ObserverServer`, `_ReplyCatcher`, and `_UdpServer` handle three different datagrams.
- `DNSMessage` and `DnsMsg` are the module's builder and the proxy's `return_msg`, not two codecs.
- `proxyv2.header` is called from both listeners.
- `hang_guard` is what conftest installs; there is no second alarm.
- `DEFAULT_PORT` is the only `853` in the Python (the proxy docstring names it).
