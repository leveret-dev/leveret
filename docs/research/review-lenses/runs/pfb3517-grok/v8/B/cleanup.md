# Cleanup review, run B

Pre-walk used (head start only; search was done as if it were absent): [Prewalk cleanup lens](t3-thread://v2/b432a8c5-0413-4028-8c04-7d343097874c/thread:delegated-task:command%3Amcp%3A710074dc-39c6-49ca-8a63-ddacb42510e6%3Adelegate-task%3A7ea9c37a-de99-480a-879d-b5fa18c93f2b).

Stated purpose used to separate need from cargo: experimental DNS proxy in front of Unbound (PR body). Toggle on: the proxy answers DNSBL and forwards the rest to loopback Unbound with PROXYv2; toggle off: unchanged. Stdlib only. TCP/DoT caps, handshake timeout, passphrase refusal, bind-then-drop-to-unbound, skip unbindable addresses, DoT failure leaves plain DNS up. Upstream EDE via `pfb_upstream_observer.py` while forwarding. Issue #3515 also describes a pfB-DNS-on / DNSBL-off mode that loads no module; the service this head generates never selects that mode (candidate 1).

Reach for cleanup rows is `n/a`. Outside-lens rows use reach.

## Candidates

1. `n/a`, sure, `pfb_dns_proxy.py:347` and `pfb_dns_proxy.py:687` and `pfb_dns_proxy.py:736`, also `pfblockerng.inc:4061`. `--no-module` / `module is None` is never selected in production. The rc line is always `--module-dir /var/unbound --user unbound` plus optional `--dot`. Nothing else under `src/` passes `--no-module`. Callers are tests: `tests/dns_proxy/test_no_module.py` (the file), `test_privilege_drop.py` (`no_module` cases), `test_integration_unbound.py` around the "pfB-DNS with DNSBL off" section. Scenario: package apply with the proxy on, DNSBL on or off. The process always boots `pfb_unbound.py`. Consequence: drop the flag, the `if self.module is None` forward-only branch in `resolve`, the `module = None if args.no_module` arm, and the tests that exist only to drive them (one ~310-line file plus the scattered cases). Issue #3515's later mode table describes this path; this head does not wire it. What would settle a "keep" decision is a production caller, which is not in this tree.

2. `n/a`, sure, `pfb_dns_proxy.py:707`. `serve(stop=, on_ready=)` has no production caller. `main` is `serve(parse_args(argv))` (`pfb_dns_proxy.py:767`). Every `stop=` / `on_ready=` is in tests (`test_frontend_e2e.py`, `test_listen_errors.py`, `test_no_module.py`, `test_privilege_drop.py`, `test_upstream_observer.py`, `test_dot.py`). The `if stop is None` signal branch is the only production path; `if on_ready is not None` (`:752`) never runs on the appliance. Consequence: remove both parameters and the callback (~15 lines). Tests would have to learn readiness and shutdown without that hook.

3. `n/a`, sure, `pfb_dns_proxy.py:303`. `Frontend(max_udp_inflight=, max_tcp_clients=)` is a test seam. `serve` constructs `Frontend(module, parse_hostport(args.upstream), args.timeout)` (`:741`) and always keeps `MAX_UDP_INFLIGHT` / `MAX_TCP_CLIENTS`. Non-defaults are only tests (`test_hostile.py` `max_udp_inflight=4`, `test_no_module.py` and `test_connection_limits.py` `max_tcp_clients` of 0, 1, or 2). Consequence: drop the two parameters. Tests can patch the constants. The caps themselves stay; they are the stated limit.

4. `n/a`, sure, `pfb_dns_proxy.py:678` and `pfb_dns_proxy.py:183`. Two CLI forms the service never sends. `--timeout` is not on the rc command and no test passes it to this parser (other `--timeout` hits in the repo are pytest, rsync, and smoke). The wait is always 5. `parse_hostport` strips `[]` around an IPv6 host; the service always passes `127.0.0.1:` plus the Unbound port (`pfblockerng.inc:4032`). Consequence: delete the `--timeout` argument (one line plus the docstring mention) and the bracket strip if IPv6 upstream is not a supported invocation. Keep the 5-second wait.

5. `n/a`, sure, `unbound_shim.py:44` and `unbound_shim.py:66` and `unbound_shim.py:154` and `unbound_shim.py:168` and `unbound_shim.py:259` and `unbound_shim.py:319`. The shim carries Unbound-shaped names and fields that `pfb_unbound.py` never reads when it runs in the proxy. Grep of `pfb_unbound.py` (the executable text, not only the `TYPE_CHECKING` import):
   - `PKT_TC`, `PKT_CD`, `PKT_AD` (`unbound_shim.py:45-49`) are not in the repo stub (`stubs/python/unboundmodule.py` has QR, AA, RD, RA only) and are not referenced by the module. `PKT_AD` is used as a sample name in `test_unbound_shim.py:328`. `dnswire.TC` (`dnswire.py:17`) is referenced only from the `PKT_TC` slot of `_PKT_WIRE`.
   - `PKT_AA` is mapped in `_PKT_WIRE` (`unbound_shim.py:50`) but every `DNSMessage(...)` in `pfb_unbound.py` passes only `PKT_QR`, `PKT_RD`, and `PKT_RA` (`:7300`, `:7367`, `:7418`, `:7452`, `:7456`, `:7500`, `:7632`). The AA bit on a relayed Unbound reply comes from wire flags in `DnsMsg.from_message`, not from `PKT_AA`.
   - `sec_status_bogus` and `sec_status_secure` are injected via `__all__` and are not in the module's import list. `sec_status_indeterminate` is in that import (`pfb_unbound.py:107`) and is never read; the module assigns the literal `2` (`:7426` and the same pattern later). `sec_status_unchecked` is only the shim's initial `rep.security` (`unbound_shim.py:158`); the module writes `.security` and nothing in the proxy reads it (`storeQueryInCache` is a no-op).
   - Written and never read by the module or the proxy: `DNSMessage.default_ttl` and `.question` (`unbound_shim.py:261-268`); `query_info.qname` and `.qclass_str` (`:175`, `:188`); `reply_info.authoritative`, `.rrset_count`, `.ns_numrrsets`, `.ar_numrrsets` (the module reads `an_numrrsets` only); `RRSetData.rrsig_count` and `.rr_ttl` (the module reads `.count` and `.rr_data`; RRSIG bytes still have to be appended after `.count` so the module's loop skips them); `module_env.cfg` and `.worker` (`:322`).
   - `dnswire.Message.opcode` (`dnswire.py:119`) is read only by `test_dnswire.py:51`. The proxy checks the opcode on the raw header (`pfb_dns_proxy.py:337`).
   Readers of the extra fields are `tests/dns_proxy/test_unbound_shim.py` (and, for `.authoritative`, `tests/test_pfb_unbound.py` against the stub, not this shim). Consequence: delete the unread fields, the three extra `PKT_*` constants, `dnswire.TC`, `Message.opcode`, and the `sec_status_*` names the module does not load. Keep RRSIG attachment into `rr_data` without the unread counter and TTL list. On the order of a few dozen lines, plus the assertions that only lock those fields.

6. `n/a`, sure for the constant, suspicion for the layouts, `dnswire.py:31` and `dnswire.py:61`. `TYPE_SRV = 33` is never referenced (`_TYPE_NAMES` already has `"SRV"` for `type_str`; the module's `RR_TYPE_SRV` is the name it actually uses). `_NAME_LAYOUTS` also expands obsolete RFC 1035 types 3, 4, 7, 8, 9, and 14 (MD, MF, MB, MG, MR, MINFO). Nothing in the proxy or the module names them; `rr_from_text` cannot emit them. A smaller parser would copy that rdata the way it copies every type not in the layout. What would settle the layouts: an upstream reply, on a resolver this proxy forwards to, whose rdata of those types contains a compression pointer that `pfb_unbound.py`'s `convert_other` then misreads. Consequence: delete one constant and six layout lines.

7. `n/a`, sure, `dnswire.py:23` and `unbound_shim.py:29`. The same RR type numbers are written twice (and a third time as `_TYPE_NAMES` in `dnswire.py:35`). Overlap: A, NS, CNAME, PTR, MX, TXT, AAAA, SRV. The shim must export `RR_TYPE_*` because `pfb_unbound.py` reads those names; it already imports `dnswire`. Consequence: alias `RR_TYPE_A = dnswire.TYPE_A` (and the rest of the overlap) instead of a second set of literals. About a dozen lines become aliases. Not a behavior split today: the literals match.

8. `n/a`, likely, `pfb_dns_proxy.py:163`. `_unmapped` and the cross-family rewrite in `proxy_endpoints` are not reached by the sockets this service binds. PHP (`pfblockerng.inc:4004`) drops scoped and link-local listen addresses. `bind` calls `socket.create_server` without `dualstack_ipv6` (`pfb_dns_proxy.py:213`), which sets `IPV6_V6ONLY`. Callers pass `peer[:2]` / `addr[:2]` (`:530`, `:578`), which drops the scope integer asyncio puts in the 4-tuple; Python's host string does not include `%iface`. The `%` strip, the v4-mapped conversion, and the "other family becomes 0.0.0.0 or ::" branch are what `test_proxy_endpoints_share_one_family_and_drop_scope_ids` feeds by hand. `proxyv2.header` parses the addresses again. Consequence: pass the socket host and port through and delete `_unmapped` (~15 lines) plus the parametrize rows that only exist for those forms. What would settle it: a FreeBSD `getpeername` on one of these listeners whose host string contains `%` or an `::ffff:` address.

9. `n/a`, sure, `tests/dns_proxy/test_listen_errors.py:51` and the copies listed here. The same test helper exists more than once.
   - `quiet_boot`: `test_listen_errors.py:51` and `test_upstream_observer.py:377` (same boot wrapper, same comment).
   - `_answers`: `test_frontend_e2e.py:54`, `test_safesearch.py:105` (identical), `test_integration_unbound.py:246` (parses first).
   - `_resolve`: `test_frontend_e2e.py:49`, `test_safesearch.py:100` (same Frontend, one parses), `test_no_module.py:53`.
   - `_framed`: `test_no_module.py:58` and `test_connection_limits.py:83` (identical).
   - `_hdr`: `test_dnswire.py:15` and `test_hostile.py:41` (same pack, different default flags).
   - `_Collector`: `test_hostile.py:138` and `test_no_module.py:62` (identical).
   - `free_port` / `_free_port`: `dot_helpers.py:23` and `test_integration_unbound.py:149` (identical).
   - The "Event + `on_ready` future + `wait` until serve is ready" loop is copied in `test_listen_errors.py:65`, `test_no_module.py` (`_serve_and_ask`), `test_privilege_drop.py`, `test_upstream_observer.py:391`, `test_frontend_e2e.py` (the real-process test), and `test_dot.py` (the serve-with-DoT test).
   Consequence: one copy of each in `frontend_helpers.py` or `dot_helpers.py`. On the order of 100–150 lines.

10. `n/a`, sure, `tests/dns_proxy/test_connection_limits.py:415`. `_a_real_traceback`, `test_the_traceback_predicate_flags_a_log_that_has_one`, and `test_the_traceback_predicate_passes_a_log_without_one` exercise the test helper `_tracebacks_logged`, not the proxy. The handshake test above them is the production subject. Consequence: delete those two tests and `_a_real_traceback` (~35 lines).

11. `n/a`, likely, `pfb_upstream_observer.py:28`. The `TYPE_CHECKING` import of `unboundmodule` is not executed. The project's gate is `mypy tests/` with `follow_imports = silent` (`pyproject.toml`), so this file's annotations are not what that gate checks. The function bodies are untyped; the names are injected by Unbound at runtime, which is why the block exists. Consequence: delete the block (~12 lines). What would settle it: a check, if one exists outside `mypy tests/`, that type-checks this file and needs the import.

12. outside lens, supported, likely, `pfb_dns_proxy.py:411` and `pfb_unbound.py:3849`. `init_standard` registers `inplace_cb_reply_cache` and `inplace_cb_reply_local`, and those callbacks only call `get_details_reply("cache"|"local", ...)`. `_send` fires `"reply_servfail"` or `"reply"` and never `"reply_cache"` or `"reply_local"`. Scenario: proxy on, DNSBL on, reply logging on, Unbound answers from its cache or a local zone. The proxy still takes the MODDONE path and logs through the `"reply"` callback, whose `get_details_reply` returns immediately unless the name is `python_control` or a noAAAA name (`pfb_unbound.py:3508`). Consequence: those replies are not logged under the cache/local tags they get when the module runs inside Unbound. Not probed past the two call sites.

13. outside lens, supported, sure, `unbound_shim.py:110`. `storeQueryInCache` returns True and stores nothing; `invalidateQueryInCache` returns. The module's SafeSearch path sets `rep.security` and treats a True return as a successful re-cache (`pfb_unbound.py:7354`). Scenario: proxy on, a SafeSearch CNAME chase. There is no validator in this process to read `security`, and the next query for that name is not served from a cache the shim kept. The shim's own comment says the cache is not modelled. Consequence: an extra Unbound round trip per chase, and the module cannot observe a failed store. Not probed further.

## Inventory

Obligations: (1) reached from a production entry and every write is read, (2) nothing superseded left behind, (3) once, (4) no production seam whose only user is a test, (5) paid for by a stated need, (6) the diff is only this change. "Hold" means each of those, with the reason given. Prototype `dns_frontend/` is not in this tree. Toggle-off still runs `pfb_unbound.py` inside Unbound; that path is the stated unchanged behaviour, not a leftover.

Files were taken in reverse path order, tests then product.

### tests/dns_proxy/test_upstream_observer.py

- `OBSERVER`, `NXDOMAIN_RECURSIVE`, `EDE15_BLOCKED`, `CLIENT`, `MODULE_EVENT_REPLY`, `Observer`, `observer`, `_upstream_response`, `_listen`, `_report`, `_frontend`, `_upstream_blocks`, `_block_option_of_hex_size`, `_block_with_options`, `MALFORMED`, and each `test_*` except where noted. Hold. They drive the observer script and `relay_upstream_response`, which is the stated EDE path. `test_the_observer_and_the_proxy_agree_on_the_socket_name` locks the two socket-name constants that cannot be one object (the observer runs inside Unbound and must not import the proxy).
- `quiet_boot` (`:377`), `_serving` (`:391`). (1)(2)(5)(6) hold. (3) fails: candidate 9. (4) n/a (test code).

### tests/dns_proxy/test_unbound_shim.py

- `_names_pfb_unbound_expects_injected`, `_load_stub`, `_clean_registry`, `_qstate`, `_retained`, and the `test_*` that assert names the module actually calls (`init` injection, logs, reply and query_response callbacks, `qname_str` / `qname_list` / `qtype_str`, rrset layout, RRSIG attached after `.count`, EDNS stripped, install/uninstall). Hold. The need is "run `pfb_unbound.py` unchanged".
- Assertions on `PKT_AA`, `qname` bytes, `qclass_str`, `rrsig_count`, `rrset_count`, `ns_numrrsets`, `ar_numrrsets`, `authoritative` (`:196`, `:233`, `:244`, `:259`, `:262`, `:302`). (3) holds as tests of the shim. (5) fails with candidate 5: they lock fields the module does not read. `PKT_AD` at `:328` is a stand-in name for install/uninstall, which is why `PKT_AD` exists in `__all__`.

### tests/dns_proxy/test_unbound_clause_shape.py

- `REPO`, `MOVE_TEST`, `PREAMBLE`, `LOOPBACK_V4`, `LOOPBACK_V6`, `LISTEN`, `_our_clause`, `_sockets`, `_unbound`, `_conf_dir`, three `test_*`. Hold. `_our_clause` reads `DnsProxyResolverMoveTest::BLOCK` rather than copying it. The Docker run checks that the clause actually moves Unbound's sockets; `unbound-checkconf` does not. Image build is shared with `test_integration_unbound.py` (`IMAGE`, `DOCKERFILE`, `_docker`). Not the same test as the integration answer tests.

### tests/dns_proxy/test_safesearch.py

- `CLIENT`, `DUCK`, `TARGET`, `VIP4`, `CNAME_TO_TARGET`, `TARGET_A`, `TARGET_AAAA`, `ZONE`, `TargetTroubles`, `cache_calls`, `_dnssec_ok_bits`, `_asked`, and each `test_*`. Hold. SafeSearch chase is what `MODULE_RESTART_NEXT` exists for in this module (`pfb_unbound.py` `safesearch` path). `cache_calls` patches `storeQueryInCache` because the shim's is a no-op (candidate 13); the helper itself is the way the test sees the call.
- `_resolve` (`:100`), `_answers` (`:105`). (3) fails: candidate 9.

### tests/dns_proxy/test_proxyv2.py

- `SIGNATURE`, `IPV4_UDP`, `IPV4_TCP`, `IPV6_UDP`, `IPV6_TCP`, eight `test_*`. Hold. They pin `proxyv2.header`, the one PROXYv2 builder (no second builder in the tree). The need is the stated header so Unbound sees the client.

### tests/dns_proxy/test_privilege_drop.py

- `NO_SUCH_USER`, `NEEDS_ROOT`, `_interpreter_for`, `_module_dir_for_any_user`, `_status_ids`, and the `test_*` for unknown user, refused drop, and the real process as `--user`. Hold. The service always passes `--user unbound` (`pfblockerng.inc:4061`). Drop-after-bind is a stated step.
- The `no_module` parameter and `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir`. (5) fails: candidate 1. The serve-until-ready block inside the parametrized test is candidate 9.

### tests/dns_proxy/test_no_module.py

- The file. (1) fails for production: nothing but tests import this behaviour. (5) fails: candidate 1. Helpers `_resolve`, `_framed`, `_Collector`, `boots`, `_serve_and_ask` are candidate 9 as well. `MODULE_ANSWERED`, `ZONE`, `VIP4`, `BLOCKED_ADDRESS` exist only for this file's scenarios.

### tests/dns_proxy/test_listen_errors.py

- `IN_USE`, `NOT_ON_THIS_BOX`, `SKIPPED`, `NONE_BOUND`, `DOT_OFF`, `DNSBL_VIP4`, `UNBINDABLE`, `busy_port`, `no_boot`, `_skip_lines`, `_dot_config`, and each `test_*`. Hold. They are the stated skip-unbindable-address and "DoT failure leaves plain DNS up" behaviour. `no_boot` forces `boot` to fail the test if it runs when nothing bound; that is the test of "exits before boot", which `serve` does (`raise ListenError` before `boot`).
- `quiet_boot`, `_serve`. (3) fails: candidate 9.

### tests/dns_proxy/test_integration_unbound.py

- `IMAGE`, `DOCKERFILE`, `BUILD_TIMEOUT`, client constants, `AUTHORITATIVE`, `_conf`, `LogTail`, `_docker`, `RunningUnbound`, `_run_unbound`, `unbound`, `observed_unbound`, `AUTHORITATIVE_DELAY`, `slow_authoritative`, `_through_frontend`, `_dnsbl_rows`, `ROUNDS`, `NULL_ADDRESS`, `REAL_ADDRESS`, `SENTINEL`, `Signature`, `SIGNATURES`, `_fresh`, `_upstream_blocks`, `_ede_codes`, and the `test_*` that use a real Unbound (block, allow, refused ACL, CNAME, SafeSearch, DoT, concurrency, upstream signatures, "Unbound hides EDE"). Hold. Distinct from the fake-Unbound unit tests: this is the real PROXYv2 listener, ACL, and observer socket. `LogTail` and the Docker fixture are used by `test_unbound_clause_shape.py` too, so they are not single-test leftovers.
- `_free_port` (`:149`), `_answers` (`:246`). (3) fails: candidate 9.
- The two "without a module" tests and `test_the_real_process_starts_with_no_pfb_unbound_py_and_forwards_to_a_real_unbound`. (5) fails: candidate 1.

### tests/dns_proxy/test_hostile.py

- `QTC`, `ZONE`, `SLOW`, `_null_rr`, `_chain_of_questions`, `_wide_name_questions`, `_pointer_chain_rrs`, `_resolve_timed`, `_AnswersOnceThenCloses`, `_ScriptedUnbound`, `_reply_for`, `_asked_over_udp`, and each `test_*` (pointer bombs, qdcount, extra RRs, QR drop, UDP inflight, EMFILE, stalled TCP reader, hang_guard alarm, idle upstream reconnect, qclass, 14-bit pointer, reply-id filter). Hold. They lock bounds the proxy enforces (`MAX_QUERY_RRS`, `_MAX_HOPS`, UDP cap, reply-id match). The UDP-cap test passes `max_udp_inflight=4`, which is candidate 3's only non-default user on this file, not a second implementation of the cap.
- `_hdr` (`:41`), `_Collector` (`:138`). (3) fails: candidate 9.

### tests/dns_proxy/test_frontend_e2e.py

- `CLIENT`, `VIP4`, `ZONE`, `_log_rows`, and the `test_*` for block answers, logging, noAAAA, python_control TXT, byte-for-byte relay, CNAME, opcode bypass, FORMERR, drop non-queries, SERVFAIL paths, NXDOMAIN rcode, callbacks, stderr restore, UDP/TCP listeners, TCP reuse, real `serve` boot. Hold. These are the proxy's stated answers and the module lifecycle (`boot` / `shutdown` / `ensure_stderr_sink`).
- `_resolve` (`:49`), `_answers` (`:54`). (3) fails: candidate 9.
- `test_proxy_endpoints_share_one_family_and_drop_scope_ids` (`:346`). (5) fails: candidate 8. The rows for ordinary IPv4 and IPv6 are the production shape; the mapped, wildcard, and `%eth0` rows are the unreachable rewrite.
- `test_parse_hostport_handles_ipv4_ipv6_and_rejects_garbage` (`:384`). The IPv4 and reject cases hold. The `[::1]` case is candidate 4.
- `test_cli_defaults_match_the_documented_contract` (`:392`). Holds for `--listen`, `--port`, `--upstream`, `--module-dir`, which the service passes. It does not pass `--timeout`; the default it would see is candidate 4.

### tests/dns_proxy/test_dot.py

- `CRT`, `KEY`, `CA1`, `CA2`, `VIP4`, `ZONE`, `OTHER`, `GOOD`, `_write_config`, and each `test_*` (port and cert, CA chain, loop break, error text, `enablessl` ignored, missing file, 0600 temp files removed on success and on failed load, DoT forward of the TLS peer, TLS 1.2 and 1.3, CLI defaults, encrypted key). Hold. These are the stated DoT requirements, including the prototype item "temp-key cleanup on a failed load" and "password= so an encrypted key fails instead of prompting".
- The `serve(..., stop=, on_ready=)` block in `test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address` (`:245`). (3) and (4) fail: candidates 9 and 2.

### tests/dns_proxy/test_dnswire.py

- `WWW`, `IN`, `_rr`, `_response`, and each `test_*` for round trip, compression, OPT/DO, text RRs (A, AAAA, CNAME, TXT, SOA), truncation, pointers, label limits, rdlength. Hold. The codec is what the proxy parses and what `DNSMessage.set_return_msg` encodes. Text types match what `pfb_unbound.py` appends.
- `_hdr` (`:15`). (3) fails: candidate 9.
- `test_parse_hand_built_query` reads `message.opcode`. That property has no production reader (candidate 5).

### tests/dns_proxy/test_connection_limits.py

- `ZONE`, `WatchedFrontend`, `Listener`, `_listener`, `listener`, `dot_listener`, `_ask`, `TRACEBACK_HEADER`, `_tracebacks_logged`, `_overload_lines`, and the `test_*` for the cap, idle timeout, handshake deadline, reset-before-handler, non-TLS client, and the cap not applying to UDP. Hold. Caps, 30s idle, and 10s handshake are stated. `WatchedFrontend` only counts accepts; it is test code, not a production subclass.
- `_framed` (`:83`). (3) fails: candidate 9.
- Constructor calls that pass `max_tcp_clients`. (4) fails: candidate 3.
- `_a_real_traceback` and the two predicate tests (`:415`). (5) fails: candidate 10.

### tests/dns_proxy/hang_guard.py

- `hang_guard`. Hold. Autouse via `conftest.py`. `PFB_TEST_TIMEOUT` and `SIGALRM` are the suite's stuck-test bound. No production hook was added for it. `test_hostile.py`'s alarm test is the check that the guard fires; that test holds (the guard is part of this change's suite).

### tests/dns_proxy/frontend_helpers.py

- `WATCHDOG`, `PROXY_FIXED`, `build_query`, `_bind_strict`, `serve_plain`, `serve_dot`, `EDNS_OPTION_EDE`, `UPSTREAM_SOA`, `UpstreamVerdict`, `_upstream_reply`, `FakeUnbound`, `FakeAuthoritative`, `split_proxy_header`, `FakeProxyUpstream`, `_UdpUpstream`, `_OneReply`, `running_proxy`. Hold. Shared fakes for the unit tests. `_bind_strict` calls production `bind` and closes on failure; it is not a second bind implementation. `FakeProxyUpstream` is the stand-in for Unbound's PROXYv2 port, which the integration file replaces with a real Unbound. Not a duplicate of `proxyv2.header`.

### tests/dns_proxy/frontend_constants.py

- `REPO_ROOT`, `SHIPPED_DIR`, `PROTO_DIR`, `DNSBL_IPV4`, `DNSBL_IPV6`, `BLOCKED`, `ALLOWED`, `INI`, `SAFESEARCH_CSV`, `BYPASSED_CLIENT`, `FILTERED_CLIENT`, `GP_BYPASS_INI`, `LogFeed`, `Booted`. Hold. `INI` / CSV / group-policy text are the module's on-disk inputs (`pfb_unbound.ini`, SafeSearch CSV, bypass list), used by `conftest.py` fixtures that several test files share. `Booted` is the boot result those tests take. Not a second copy of production config.

### tests/dns_proxy/dot_helpers.py

- `REFID`, `free_port`, `make_certificate`, `b64`, `cert_element`, `ca_element`, `config_xml`. Hold for the certificate and config.xml builders: production reads real `config.xml`, tests have to write one. `make_certificate` needs the openssl CLI and is not shipped. (3) fails for `free_port`: candidate 9.

### tests/dns_proxy/conftest.py

- `module_dir`, `booted`, `safesearch_csv`, `ss_booted`, `bypass_list`, `gp_booted`, `forwarding_ini`, `fwd_booted`, `certificate`. Hold. They put the shipped module on `sys.path` and boot it through `boot()`, which is the production lifecycle. `ss_booted` / `gp_booted` / `fwd_booted` are the module's real SafeSearch, group-policy, and forwarding inputs, not extra product modes.

### src/.../dns_proxy/unbound_shim.py

- `MODULE_ID`, `RR_CLASS_IN`, `PKT_QR`, `PKT_RD`, `PKT_RA`, `RCODE_NOERROR`, `RCODE_NXDOMAIN`, `MODULE_EVENT_*`, `MODULE_WAIT_MODULE`, `MODULE_RESTART_NEXT`, `MODULE_ERROR`, `MODULE_FINISHED`, `MODULE_WAIT_SUBQUERY` (the module's import list includes it; `operate` in the module can return it), `sec_status_insecure`, `_MODULE_COUNT`, `callbacks`, `_log`, `log_info`, `log_warn`, `log_err`, `_registrar`, the five `register_inplace_cb_*`, `storeQueryInCache`, `invalidateQueryInCache` (the module calls them; the bodies are the documented no-op, candidate 13), `RRSetKey`, `RRSetData.count` and `.rr_data`, `RRSetEntry`, `RRSet`, `RRSets.__getitem__` (past-the-end is None, which the module's loops rely on), `reply_info` flags/ttl/security/an_numrrsets/rrsets, `query_info` qname_str/qtype/qclass/qname_list/qtype_str, `_rr_data`, `_build_rrsets` (including the RRSIG-after-count path), `DnsMsg`, `DnsMsg.from_message`, `DNSMessage.__init__` parameters the module passes (`rr_name`, `rr_type`, `rr_class`, `query_flags`) and `.set_return_msg`, `ReplyAddr`, `MeshReply` (`.next` is walked by `get_q_ip` at `pfb_unbound.py:2698`), `MeshInfo`, `ExtState`, `module_env` as the object passed to `init_standard`, `module_qstate`, `EdnsOpt`, `fire_reply_callback`, `fire_query_response`, `__all__` entries that match the module's import, `_MISSING`, `_Saved`, `_saved`, `install`, `uninstall`. Hold. This is the runtime the shipped module executes. It is not a second copy of `stubs/python/unboundmodule.py`: that file is `...` bodies for `tests/test_pfb_unbound.py`, and `pfb_unbound.py` must stay byte-identical, so the stub cannot be replaced by this shim.
- `RR_TYPE_*` literals that duplicate `dnswire.TYPE_*`. (3) fails: candidate 7. The names themselves hold (the module reads them, including the `rr_types` tuple at `pfb_unbound.py:1800`).
- `PKT_AA`, `PKT_TC`, `PKT_CD`, `PKT_AD`, `_PKT_WIRE` slots for those bits, `sec_status_unchecked`, `sec_status_bogus`, `sec_status_indeterminate`, `sec_status_secure`, `DNSMessage.default_ttl`, `DNSMessage.question`, `query_info.qname`, `query_info.qclass_str`, `reply_info.authoritative`, `rrset_count`, `ns_numrrsets`, `ar_numrrsets`, `RRSetData.rrsig_count`, `RRSetData.rr_ttl`, `module_env.cfg`, `module_env.worker`. (1) and (5) fail: candidate 5.

### src/.../dns_proxy/proxyv2.py

- `SIGNATURE`, `_VERSION_PROXY`, `header`. Hold. `header` is called from `_tcp_client` and `_UdpServer._handle`. No other PROXYv2 writer in the package. Family check inside `header` is what `proxy_endpoints` tries to pre-satisfy (candidate 8).

### src/.../dns_proxy/pfsense_dot.py

- `DEFAULT_PORT`, `DotConfigError`, `DotSettings`, `_text`, `_decode`, `_ca_chain`, `read_settings`, `_refuse_passphrase`, `server_context`. Hold. `--dot` is on the rc command when the saved resolver had `enablessl`. The reads are `unbound/sslcertref`, `unbound/tlsport`, the cert, and its CA chain, which is the stated set. `enablessl` is intentionally not read. Passphrase callback, 0700 directory, and 0600 files are the stated "encrypted key fails, files do not outlive the load". Branches for missing file, bad XML, empty refid, missing cert, bad base64, broken CA chain, and non-port `tlsport` are config.xml shapes the box can store. No field here is only for tests.

### src/.../dns_proxy/pfb_upstream_observer.py

- `SOCKET`, `_sock`, `_warned`, `init_standard`, `deinit`, `inform_super`, `operate`, `relay_upstream_response`. Hold. Unbound's pythonmod looks up `init_standard`, `deinit`, `inform_super`, and `operate`. `inform_super` returns True because this script has no subquery; the symbol has to exist. `operate` only moves `ext_state` so the module chain continues. `relay_upstream_response` is the stated raw-upstream report. `SOCKET` matching `OBSERVER_SOCKET` is locked by a test because the two processes cannot share a module. The JSON keys are the ones `_upstream_report` reads.
- `TYPE_CHECKING` import (`:28`). (1) fails: candidate 11.

### src/.../dns_proxy/pfb_dns_proxy.py

- `LOG_DIR`, `TCP_IDLE_TIMEOUT`, `RCODE_FORMERR`, `RCODE_SERVFAIL`, `MAX_QUERY_RRS`, `MAX_UDP_INFLIGHT`, `MAX_TCP_CLIENTS`, `TLS_HANDSHAKE_TIMEOUT`, `OBSERVER_SOCKET`, `MAX_REPORT_OPTIONS`, `MAX_REPORT_OPTION_HEX`, `MAX_REPORT_QNAME`, `Forward`, `ensure_stderr_sink`, `_stderr_before_boot`, `boot`, `shutdown`, `DropError`, `lookup_user`, `drop_privileges`, `Listener`, `ListenError`, `bind`, `bind_all`, `_edns_for`, `_error`, `_answer`, `_is_u16`, `_upstream_report`, `Frontend` fields that `serve` and the socket classes use, `_operate`, `resolve` (header check, FORMERR, module path, chase, `_send`), `_chase_cname`, `_send`, `relay_upstream_response`, `serve_observer`, `spawn`, `_task_done`, `serve_listeners`, `stop`, `_turn_away`, `_tcp_client`, `_UdpServer`, `_ObserverServer`, `_ReplyCatcher`, `_forward_udp`, `_TcpUpstream`, `parse_args` for `--listen`, `--port`, `--upstream`, `--module-dir`, `--dot`, `--pfsense-config`, `--user`, `_dot_setup`, `serve` body (bind, drop, boot, observer, signals, shutdown), `main`. Hold. Each is on the path `main` → `serve` → listeners, or on `boot` of the shipped module. Report caps are the bound on datagrams accepted on the 0600 observer socket. `error_received` on `_ReplyCatcher` is the ICMP error on a connected UDP socket when Unbound is down.
- `--no-module` and `resolve`'s `self.module is None` arm (`:347`, `:687`, `:736`). (1) and (5) fail: candidate 1.
- `serve`'s `stop` and `on_ready` (`:710`). (4) fails: candidate 2.
- `max_udp_inflight` and `max_tcp_clients` parameters (`:303`). (4) fails: candidate 3. The attributes are read by the cap checks; the production values are the constants.
- `--timeout` (`:678`) and `parse_hostport`'s bracket strip (`:183`). (1) for the bracket branch, (5) for the flag: candidate 4. `parse_hostport` itself holds: the service's `127.0.0.1:5353` goes through it.
- `_unmapped`, and `proxy_endpoints`' mapped-address and cross-family branches (`:163`). (5) fails: candidate 8. Calling `proxy_endpoints` before `proxyv2.header` holds as the place the client string is taken from; the rewrites are the part that does not.

### src/.../dns_proxy/dnswire.py

- `QR`, `AA`, `RD`, `RA`, `CD`, `CLASS_IN`, `TYPE_A`, `TYPE_NS`, `TYPE_CNAME`, `TYPE_SOA`, `TYPE_PTR`, `TYPE_MX`, `TYPE_TXT`, `TYPE_AAAA`, `TYPE_OPT`, `TYPE_RRSIG`, `_TYPE_NAMES`, `_NAME_LAYOUTS` for NS, CNAME, SOA, PTR, MX, `_MAX_NAME`, `_MAX_LABEL`, `_MAX_HOPS`, `_HEADER`, `WireError`, `type_str`, `Question`, `RR`, `Message` (including `.rcode`), `make_opt`, `_label_text`, `labels_to_text`, `name_to_labels`, `encode_name`, `name_from_rdata`, `_read_labels`, `_expand_rdata`, `parse`, `encode`, `_txt_rdata`, `_soa_rdata`, `_TEXT_RDATA`, `rr_from_text`. Hold. `parse` feeds `DnsMsg.from_message` and the chase. `encode` builds errors, module answers, and the chase query. Name layouts for NS/CNAME/SOA/PTR/MX are the compressed rdata the module then reads via `rr_data`. Text types are exactly the ones `DNSMessage` is given. `type_str` is the log line in `resolve` and `query_info.qtype_str`. `CD` is copied onto errors and stripped from upstream replies. `AA` is copied from `rep.flags` of a parsed reply.
- `TYPE_*` literals that the shim repeats. (3) fails: candidate 7.
- `TC` (`:17`). (1) fails: candidate 5.
- `TYPE_SRV` (`:31`) and obsolete layout keys 3, 4, 7, 8, 9, 14 (`:63`). (1) for `TYPE_SRV`, (5) for the obsolete keys: candidate 6.
- `Message.opcode` (`:119`). (1) fails: candidate 5.

### Dependencies, files, and the service entry

- Files `dnswire.py`, `pfb_dns_proxy.py`, `pfb_upstream_observer.py`, `pfsense_dot.py`, `proxyv2.py`, `unbound_shim.py`. Hold as the shipped set. Imports are stdlib plus these modules. No third-party DNS library: the package constraint is stdlib, and dnspython stays in the smoke extra, so this codec is not a second runtime stack beside one the proxy could import.
- `pfblockerng.sh` `PFB_PY_SHIPPED` copies `pfb_upstream_observer.py` from `dns_proxy/` into the chroot and leaves the other five modules in the package directory, which is where `pfb_python.sh -u .../dns_proxy/pfb_dns_proxy.py` loads them. Hold. The observer is the only file Unbound's chroot must see.
- `__pycache__/*.pyc` under `dns_proxy/` is not a unit of the change.

## Outside my lens

- None beyond candidates 12 and 13, which have a file and a scenario.

### Pre-walk items checked after the list was written

The completed pre-walk is the same list already used above. These rows were only sketched on the first pass; they were read before this note.

- `.agents/policy/testing.md`. Hold as a reason the suite is large: every branch and every new behaviour ships a failing assertion, runtime claims need the smoke seat, and brand-new code still asserts real behaviour. The same page says test maintenance does not need tests-of-tests, which is candidate 10. It does not license deleting the Docker, smoke, or unit files that pin different subjects.
- `docs/misc/architecture-notes.md` "Experimental DNS proxy mode" (`:365`). Hold. The service line it quotes matches `pfb_dns_proxy_service()` (no `--no-module`, `--dot` only when `enablessl` was saved). It is the new design, not a description of the pre-proxy path. It does not mention the unused `--no-module` flag (candidate 1).
- `pfb_unbound_dnsbl()` (`pfblockerng.inc:9871`). Hold. `$module` is `pfb_unbound.py` only when DNSBL is on, the toggle is off, and there is no snapshot; otherwise the script is the observer while forwarding, or none. The chroot still receives `pfb_unbound.py` because `--module-dir /var/unbound` imports it from there. Not a leftover that assumes the module always runs inside Unbound.
- `tests/test_dnsbl_chroot_teardown_contract.py` and `tests/shell/pfblockerng_dnsbl_cache_spec.sh`. Hold as two checks, not one copied assertion. The Python test reads `PFB_PY_SHIPPED` and forbids PHP from unlinking those names itself. The shell spec runs `dnsbl_cache stage` and checks `dns_proxy/pfb_upstream_observer.py` lands as `/var/unbound/pfb_upstream_observer.py` with no `dns_proxy/` directory in the chroot. The other five proxy modules stay in the package directory, which is where `pfb_python.sh -u` loads them.
- `test_hostile.py` vs `test_connection_limits.py`, `test_upstream_observer.py` vs the integration observer section, `test_unbound_clause_shape.py` vs integration. Hold. UDP inflight and pointer bombs versus TCP/DoT caps; a script-level datagram versus Unbound actually loading the observer; the clause's sockets versus answer bytes. `test_smoke_dns_proxy.py` is the live seat the testing policy requires, not a second copy of the unit file.
- `test_safesearch.py` patching `storeQueryInCache`. The patch is how the test sees the call. The production function is the no-op in candidate 13, not a seam added for the patch.
- `stubs/python/unboundmodule.py` next to `unbound_shim.py` next to `tests/test_pfb_unbound.py`. Hold. The stub is `...` bodies for the existing module tests. The shim is the runtime. `pfb_unbound.py` stays byte-identical, so the stub cannot be replaced by the shim.

## Not checked

- Tests were not run.
- Test bodies were not compared assertion-by-assertion for a second copy of the same scenario, beyond the helpers in candidate 9 and the pairs named above.
- FreeBSD `getpeername` string form was not executed (candidate 8).
- `dnswire` was not checked against the RFCs beyond the code and its tests.
- PHP, rc, and UI were read only where they choose the proxy's argv, the listen-address filter, the module-versus-observer script, and the chroot copy. The rest of that side is out of scope.
