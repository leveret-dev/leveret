# Focused review: area `intent`, run 3

Target: pfBlockerNG/pfBlockerNG#3517 at `8ce115ea`, Python part (`src/usr/local/pkg/pfblockerng/dns_proxy/`,
`tests/dns_proxy/`). Paths below are relative to the checkout root; `P/` stands for
`src/usr/local/pkg/pfblockerng/dns_proxy/` and `T/` for `tests/dns_proxy/`.

Pre-walk: the subagent ran and its list was used as a cross-check. Nothing was executed; every verdict comes from
reading. The six production files and `conftest.py`, `hang_guard.py`, `frontend_constants.py`, `test_hostile.py`
were read whole. The other 15 test files were read by test name, docstring and selected bodies only (see "Not
checked").

## 1. Candidates

| # | Reach | Conf. | Where | What is wrong | Scenario | Consequence | Reasoning / what would settle it |
|---|---|---|---|---|---|---|---|
| 1 | default | sure (Python side), likely (PHP side) | `P/pfb_dns_proxy.py:18,25-28,347-352,687,736,745`; `T/test_no_module.py` (317 lines); launcher `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4061` | Issue #3515 as amended on 2026-10-18 requires the feature to be "pfB-DNS": its own top-level tab, a toggle independent of DNSBL, and a third mode (pfB-DNS on, DNSBL off: no module, forward everything). The PR says "Fixes #3515" but its body describes a DNSBL-page checkbox directly below Group Policy and says disabling DNSBL restores the Resolver. The Python part carries the third mode (`--no-module`), but the only launcher never passes `--no-module`. | Operator turns the proxy on with DNSBL off. | The mode the issue requires is not reachable on an appliance; the PR closes an issue it does not deliver. `--no-module` (about 15 production lines, one 317-line test file, parts of `test_privilege_drop.py` and `test_integration_unbound.py`) is code no production entry point reaches. The PR body never mentions `--no-module`. | `grep -rn "no-module\|no_module"` over the checkout hits only `P/pfb_dns_proxy.py` and three test files. `pfblockerng.inc:4061` builds the command without it. `grep "pfB-DNS"` under `src/usr/local/www` finds nothing; the checkbox is in `pfblockerng_dnsbl.php:2873`. Settle: author either wires the mode or drops "Fixes" and the flag. |
| 2 | n/a | sure | `P/pfb_dns_proxy.py:15,678` (`--timeout`), `:674` (`--upstream`), `:676` (`--module-dir`), `:681` (`--pfsense-config`), `:19,686` (`--user` default "keep root") | Options whose production value never varies. The launcher passes `--upstream 127.0.0.1:5353`, `--module-dir /var/unbound`, `--pfsense-config /cf/conf/config.xml` (all equal to the defaults), never passes `--timeout`, and always passes `--user unbound`. | n/a | Author could drop `--timeout` and `--pfsense-config` as options (constants serve), or stop passing defaults from PHP. About 10 lines plus header text. | Launcher at `pfblockerng.inc:4032-4061`; `PFB_DNS_PROXY_UNBOUND_PORT = '5353'` at `:3552`. Tests are the only callers that vary them. |
| 3 | latent | sure | `P/pfb_dns_proxy.py:19` ("default: keep it"), `:433-448` (`serve_observer`), `P/pfb_upstream_observer.py:91-94` | Docstring of `serve_observer` says the socket is "mode 0600, so only its owner (the user Unbound runs as) can report". The owner is the user the proxy runs as. That is Unbound's user only when `--user unbound` is given; the documented default keeps root. | Proxy started as documented in the module header (line 6-7, no `--user`) with forwarding on. | Socket is `root:… 0600`; Unbound (user `unbound`) gets `EACCES` on every `sendto`, which the observer swallows (`except OSError: pass`). Upstream-block logging is silently off, with no log line on either side. | The header example and the default contradict the claim; nothing checks that the socket owner can be reached by Unbound. |
| 4 | supported | likely | `P/pfb_dns_proxy.py:37-39` ("It exits 1 only when no address binds UDP+TCP"), `:696-704`, `:765-771`; `P/pfsense_dot.py:102-113` | The universal is false, and the PR body's "A DoT configuration error keeps the plain listeners up" holds only for `DotConfigError`. `server_context()` wraps only `load_cert_chain` in `try`; `tempfile.TemporaryDirectory`, `os.open` and `handle.write` raise plain `OSError` (temp dir full or read-only), which `_dot_setup` does not catch and `main()` does not catch. `boot()` failing (`RuntimeError`, `ImportError`) also ends the process with a traceback. | `--dot` on a box whose temp directory is full or not writable; or `init_standard()` returns false. | Process dies with a traceback (exit 1) before serving; `daemon -r -R 5` relaunches every 5 s; all DNS on the proxy's addresses is down, which is exactly what the header says the DoT path avoids. | `main()` catches only `DropError`, `ListenError`. The same header lists unknown user as a second exit-1 cause, so the "only" contradicts its own paragraph at lines 21-23. |
| 5 | n/a | sure | `P/pfb_upstream_observer.py:47,60,66,70,80` and the file as a whole | Rule (`.agents/context/lang-python.md`): "target Python 3.11+; `from __future__ import annotations`. Type-hint new functions". The new file has no `from __future__ import annotations` and none of its five functions has a type hint. | n/a | Rule violation in a new shipped file. | `grep -L "from __future__ import annotations"` over both scoped directories lists only this file. |
| 6 | n/a | sure | `P/unbound_shim.py:45,47,49,382-388` (`PKT_TC`, `PKT_CD`, `PKT_AD`), also `PKT_AA`, `sec_status_bogus`, `sec_status_secure`, `sec_status_unchecked` in `__all__` | Rule (`lang-python.md`): "Unbound inject API symbols … as runtime globals; declared once in `stubs/python/unboundmodule.py` … Add new injected symbol there." The shim injects `PKT_AD`, `PKT_CD`, `PKT_TC` onto `builtins`; the stub does not declare them. Separately, `pfb_unbound.py` imports none of `PKT_AA/AD/CD/TC`, `sec_status_bogus/secure/unchecked`, so these seven are injected for no consumer. | n/a | Remove seven names from `__all__` (and four rows of `_PKT_WIRE`), or declare the three in the stub. `T/test_unbound_shim.py:62` compares values only for names `pfb_unbound.py` imports, so the extra ones are unpinned. | Checked each `__all__` name against `^name\b` in the stub; checked each against the `TYPE_CHECKING` list at `pfb_unbound.py:67-110`. |
| 7 | n/a | sure | `T/test_hostile.py:38,89-93,106-113` | Rule (`.agents/policy/testing.md`, "Synchronize — duration never an assertion"): "never elapsed-wall-clock floors or ceilings". Two tests assert `time.perf_counter() - started < SLOW` with `SLOW = 0.05`. The test name "…without_being_parsed" is supported only by that timing. | Loaded CI runner, or `-n auto` (the repo default, `pyproject.toml:112`) on a busy host. | Flaky red unrelated to the code; and "not parsed" is not actually asserted (a parse that fails fast passes too). | A spy on `dnswire.parse` would assert the claim without a clock. |
| 8 | n/a | sure | `T/test_hostile.py:165-167,292`; `:155,363` (`timeout=0.3`) | Rules: `lang-python.md` "No fixed-time waits to coordinate concurrency (issue #456)"; `testing.md` "Assert absence only after a completion/drain barrier … never … fixed sleeps as coordination". Line 165-166 polls with `sleep(0.01)`, line 167 sleeps 0.3 s to assert that six replies do not arrive, line 292 sleeps 0.1 s "to let the upstream's close arrive". | Slow runner: at 292 the close has not arrived, the second query reuses the connection and the "reopened once" path may still pass or fail by timing. | Order- and time-dependent verdicts; rule violations. | `grep -n "sleep("` over both directories: only these. |
| 9 | n/a | sure | `P/dnswire.py:376,378` (`rtype.upper()` twice), `:372,380` (`int(ttl)` twice); `P/pfsense_dot.py:86` (`int(port)` twice); `P/pfb_dns_proxy.py:181,183` (`int(port)` twice) | Rule (`.agents/policy/coding.md`, "Normalize once"): "Derive normalized form of value once, bind to variable … never re-run same pure operation (`strip`/`trim`, `lower`/`strtolower`, …) on same input across successive expressions". | n/a | Bind once in each of the four places. `rr_from_text` runs for every answer the module builds. | Read at the cited lines. |
| 10 | n/a | likely | `P/unbound_shim.py:75,95-107,346-367`; `P/pfb_dns_proxy.py:411-413` | Rule (`coding.md`, ADR-28 item 1, Python column): "`enum.Enum` / `typing.Literal`; predicates return `bool`" for mode values. The callback kind is a bare `str` (`"reply"`, `"reply_servfail"`, `"query_response"`, …) in new code. | n/a | Use a `Literal` or an enum for `kind`. | The rule names settings/mode values; whether a callback kind counts is the author's call. |
| 11 | n/a | sure | `P/unbound_shim.py:424-481` (`_Saved`, `_MISSING`, `uninstall()`, the "already installed" guard), `P/pfb_dns_proxy.py:111,118,125,135` (`_stderr_before_boot` restore) | Production code that serves only in-process tests. On the appliance the process exits right after `shutdown()` or after a failed `boot()`; restoring `builtins`, `sys.modules`, `sys.path` and `sys.stderr` has no observer there. | n/a | About 45 lines could move to the test fixtures; production needs `install()` and `module.deinit()`. | Only callers of `uninstall()` in production are the failure path of `boot()`/`install()` and `shutdown()`, each followed by process exit. |
| 12 | n/a | sure | `P/pfb_dns_proxy.py:303-304,309-310` (`max_udp_inflight`, `max_tcp_clients` parameters), `:710-711,752-758` (`stop=`, `on_ready=` of `serve()`) | Parameters that production always leaves at their default: `serve()` is called once, as `serve(parse_args(argv))`, and `Frontend` once, with three arguments. They exist for the tests. | n/a | Remove four parameters; tests can monkeypatch the constants (they already do for `TCP_IDLE_TIMEOUT`). | `grep "stop="` in `P/`: none. `grep max_udp_inflight` in `P/`: definition and reads only. |
| 13 | n/a | sure | `P/unbound_shim.py`: `query_info.qname` (`:174-176`), `qclass_str` (`:187-189`), `reply_info.rrset_count` (`:163-165`), `.authoritative` (`:161,245`), `RRSetData.rr_ttl` and `rrsig_count`, `ReplyAddr.port` / `client_port` (always 0), `module_qstate.query_flags` (written at `pfb_dns_proxy.py:354`, never read), `DNSMessage.default_ttl` and `.question`, `module_env.cfg/.worker`, `_MODULE_COUNT = 16`; `P/dnswire.py:118-120` (`Message.opcode`) | Fields and properties nothing in production reads. `pfb_unbound.py` has zero uses of `qclass_str`, `.qname`, `rrset_count`, `.authoritative`, `rr_ttl`, `rrsig_count`, `query_flags`, `default_ttl`, `.question`, `.port`, `.cfg`, `.worker`. `Message.opcode` is unused while `resolve()` recomputes `(flags >> 11) & 0xF` by hand at `pfb_dns_proxy.py:337`. | n/a | Delete about 30 lines, or use `Message.opcode` at the one place that needs it. | Counted with `grep -c` in `pfb_unbound.py` and `P/*.py` for each name. Only tests read them. |
| 14 | n/a | likely | `P/pfb_dns_proxy.py:163-176` (`_unmapped`, `proxy_endpoints`); `T/test_frontend_e2e.py:340-349` | Handles scenarios that cannot occur where the code runs. `bind()` makes every IPv6 TCP socket `IPV6_V6ONLY` (`socket.create_server` default) and the launcher passes only concrete, non-link-local, non-wildcard addresses (`pfb_dns_proxy_listen()` filters `%` and link-local; `pfblockerng.inc:4003-4012`). So an IPv4-mapped peer and a local address of the other family do not happen. | n/a | `proxy_endpoints` shrinks to stripping the scope id (about 8 lines and 3 test rows). | The UDP socket at `:217` does not set `IPV6_V6ONLY`, but it is bound to one concrete IPv6 address, which never receives IPv4. Settle: confirm no supported path passes `::`. |
| 15 | n/a | suspicion | `P/pfb_dns_proxy.py:104-108` (`ensure_stderr_sink`), header line 52 | A production function for a state the header says does not exist on the appliance ("The module expects /var/log/pfblockerng to exist, as on pfSense"). The test comment says it was "seen when /var/log/pfblockerng is absent", which is the developer host. | n/a | Move to the test fixture (5 lines), unless the directory can be missing at boot. | Settle: can the proxy start before the package creates the directory (RAM-disk `/var`)? Also, the check runs after the privilege drop, so "unusable" then means "not writable by `unbound`". |
| 16 | n/a | likely | `T/hang_guard.py` (31 lines), `T/conftest.py:15`, `T/test_hostile.py:243-256` | A hand-rolled per-test SIGALRM timeout, with its own test, while the repository already pins `pytest-timeout==2.4.0` (`pyproject.toml:78`, smoke group) and registers its `timeout` mark (`:126`). Also `testing.md`: the outer watchdog must "report `STUCK/ENVIRONMENT` distinctly"; this one raises `TimeoutError("test exceeded … s: hung?")`. | n/a | Replace with the existing dependency (moved to the dev group) or justify; about 45 lines. | The plugin is installed "in the smoke env only", so the author may have avoided a dev dependency on purpose. |
| 17 | n/a | sure | `T/test_frontend_e2e.py:95-98` | Test name says "clears_rd"; the code copies RD from the query (`_answer`, `pfb_dns_proxy.py:258`). The test sends `rd=False` and asserts RD is 0, so it pins "RD is not set when the client did not set it", not a clearing. | n/a | Rename, and add the `rd=True` side (`testing.md`: "Boolean gets off and on"). | `_answer` flags: `(query.flags & (RD | CD))`. |
| 18 | n/a | sure | `T/test_frontend_e2e.py:392-396` | "test_cli_defaults_match_the_documented_contract" checks 4 of the 9 documented options; `--timeout 5`, `--dot` off, `--pfsense-config`, `--user`, `--no-module` are pinned elsewhere or (for `--timeout`) nowhere. | n/a | The documented default of `--timeout` (header line 15) has no test. | `grep -- "--timeout\|args.timeout"` in `T/`: no default assertion found. |
| 19 | n/a | sure | `P/pfb_dns_proxy.py:1,671` ("issue #3512"), `T/frontend_constants.py:13` (`PROTO_DIR`), `P/pfb_dns_proxy.py:9-19` vs `:672-687` | Leftovers of the prototype: the shipped file and its `--help` name the prototype issue #3512, not #3515, and the tests call the shipped directory `PROTO_DIR`. The option list exists twice (header and argparse help); `coding.md` keeps usage in the header "unless script itself prints equivalent `--help`/usage", which it does. | n/a | Rename; keep one option list. | Read at the cited lines. |
| 20 | n/a | suspicion | `P/pfb_dns_proxy.py:48-50,508-512,553-554,568-570,587-588` | "one log line per burst" holds only if the client set drains to zero between bursts: `tcp_overloaded` resets when `_clients` is empty, `udp_overloaded` when `udp_inflight == 0`. | A box with one long-lived TCP/DoT client, or steady UDP load, after the first overload. | Every later overload is silent; the operator sees one warning ever. | The warning text says "until the clients drain", so this may be the intent; the header's wording is stronger. |
| 21 | supported | suspicion (outside area) | `P/pfb_dns_proxy.py:90` (`MAX_TCP_CLIENTS = 128`, "each opens one Unbound connection lazily"), `:632-664` | Each client connection holds its own upstream TCP connection for up to 30 s idle. Unbound limits incoming TCP per thread (`incoming-num-tcp`, 10 by default, and pfSense writes its own value). | More concurrent TCP/DoT clients than Unbound's limit. | Later clients' forwards wait in Unbound's backlog and time out as SERVFAIL after 5 s, although the proxy accepted them; the cap of 128 is not the effective one. | Rests on memory of Unbound's and pfSense's defaults. Settle: read `incoming-num-tcp` in a generated `unbound.conf`. |
| 22 | supported | suspicion (outside area) | `P/dnswire.py:340-344` (`shlex.split`), caller `pfb_unbound.py:7501` | TXT rdata text is tokenised with a POSIX shell lexer, not a zone-file parser. A control message containing `"` or a trailing backslash raises `ValueError`; one longer than 255 octets is rejected. | `python_control` reply whose message has such characters or length. | `set_return_msg` returns False, the module sets `MODULE_ERROR`, the client gets SERVFAIL where Unbound's own parser may have answered. | Settle: what `control_msg` can hold, and how Unbound's `DNSMessage` treats the same text. |
| 23 | supported | suspicion (outside area) | `P/pfb_dns_proxy.py:6` (launch through `pfb_python.sh`, no `-B`), `src/usr/local/pkg/pfblockerng/pfb_python.sh` | The proxy imports its four sibling modules as root before the privilege drop, so CPython writes `dns_proxy/__pycache__/*.pyc` into the package directory. Nothing in the uninstall path removes them. | Enable the proxy once, then uninstall the package. | Files the package does not own stay behind in `/usr/local/pkg/pfblockerng/dns_proxy/`. The PR body lists what uninstall removes and does not cover this. | No `-B` or `PYTHONDONTWRITEBYTECODE` found in the launcher or wrapper. Settle on a box. |
| 24 | supported | suspicion (outside area) | `P/pfb_dns_proxy.py:96` ("4 KiB: more than an upstream UDP reply holds"), `P/pfb_upstream_observer.py:92` | The cap reasons about UDP only. Unbound also fetches over TCP (up to 64 KiB), and the report travels in one Unix datagram, whose kernel size limit on FreeBSD may be below the 16 KiB a full report can reach. | Upstream reply with a large EDNS option. | Report rejected as malformed (one warning, then silent) or dropped at `sendto` with `EMSGSIZE` (swallowed): that upstream block is not logged. | Rests on memory of `net.local.dgram.maxdgram`. |
| 25 | n/a | suspicion | PR body, "Evidence" | Gates are cited at `7d2b3b7fa`; the reviewed head is `8ce115ea`. The "red→green proof … each with scratch mutations" and "7-model review" claims have no artifact in the checkout. The smoke count is consistent (16 test functions in `tests/smoke/test_smoke_dns_proxy.py`). | n/a | Evidence may describe an older commit. | The checkout has no history, so the relation of the two commits cannot be read. |

Count: 25.

## 2. The walk

### Statements

- **PR body, "Shipped proxy"**: standard library only: true (imports of the six files read). Launched through
  `pfb_python.sh`: true (`pfblockerng.inc:4061`). Cap before handshake, handshake timeout: true
  (`_tcp_client` checks `len(self._clients)` first; `start_tls(..., ssl_handshake_timeout=10)`). Passphrase refused:
  true by reading (`password=_refuse_passphrase`); `assumed` that CPython re-raises the callback's exception.
  Bind, drop, boot order: true (`serve()` 729-736). "Exits only when no plain address binds", "DoT configuration error
  keeps the plain listeners up": candidate 4.
- **PR body, "Upstream block detection"**: observer, 0600 socket, module's handler fired: true by reading;
  candidate 3 for the ownership claim.
- **PR body vs issue #3515**: candidate 1. Issue items "cap TCP/DoT", "`password=`", tests for temp-key cleanup
  (`T/test_dot.py:183`), DO bit on the chase (`T/test_safesearch.py:173`), UDP reply-ID check
  (`T/test_hostile.py:374`): present.
- **PR body, "Evidence"**: candidate 25.
- **`pfb_dns_proxy.py` header (1-53)**: defaults match `parse_args`; limits 128/512/10 s match the constants;
  `--no-module` paragraph matches `serve()` and `resolve()` except that "forwarded as it is" follows the header
  checks (stated). "Exits 1 only": candidate 4. "one log line per burst": candidate 20.
- **Constants' comments (85-97)**: 30 s and asyncio's 60 s agree with what I know (memory); `4 * 255` ≤ 1024 true;
  line 96: candidate 24.
- **`_error` docstring** ("as Unbound's error_encode"): flags as I remember that function; `assumed`.
- **`unbound_shim.py` header**: "not modelled" list matches the code (no-op cache calls, two callback kinds never
  fired). Claims about `interface.i`/`createResponse` behaviour: `assumed`, not looked up.
- **`pfsense_dot.py` header**: matches the code; pfSense's own behaviour (`tlsport` fallback, chain order):
  `assumed` from memory.
- **`pfb_upstream_observer.py` docstring**: matches the code.
- **Test names**: candidates 7, 17, 18. Names checked against bodies and found accurate:
  `test_every_name_pfb_unbound_expects_is_provided`, `…observer_registers…and_nothing_else`,
  `…observer_and_the_proxy_agree_on_the_socket_name`, `…observer_socket_exists_only_with_a_module`,
  the two pointer-chain tests (200 rejected, 100 accepted: limit 127).

### Rules

Read whole: `AGENTS.md`, `.agents/policy/coding.md`, `.agents/policy/testing.md`, `.agents/context/lang-python.md`.

- `from __future__ import annotations`, type hints: candidate 5. No bare `except:` anywhere.
- Stdlib only: holds. No direct interpreter on the appliance: holds for the launcher; `sys.executable` in tests
  runs on the dev host.
- Injected symbols in the stub: candidate 6.
- No fixed-time waits; duration never an assertion: candidates 7, 8.
- Skips gated: the one `skipif` (`T/test_privilege_drop.py:34`) has both ids in `tests/skip-allowlist.txt:80-81`.
  The two `[no-module]`-style parametrisations at `:255` were not matched against the allowlist (see "Not checked").
- Comment narration (phase numbers, review archaeology): none found by grep in either directory.
- Normalize once: candidate 9. ADR-28 item 1: candidate 10. Item 4 (no regex): holds.
- "Every registered config field go through `PfbConfig`": `pfsense_dot.py` reads `unbound/*` and `<cert>` from
  `config.xml` directly. These are pfSense's keys, not registered pfBlockerNG fields, so I did not file it.
- Comment budget (≤3 lines mid-code): several function docstrings run longer (`_chase_cname`, `resolve`,
  `serve`); they carry contract facts, which the rule protects, so not filed.

### Additions

- CLI options: candidates 1, 2. `Frontend`/`serve` parameters: candidate 12.
- `proxy_endpoints`/`_unmapped`: candidate 14. `ensure_stderr_sink`: candidate 15.
- `unbound_shim.py` classes and names against `pfb_unbound.py`'s use: candidates 6, 11, 13. Needed and kept:
  `RRSets.__getitem__` (module tests `rrsets[0] is not None`), `MeshReply.next`, the four registrars, the no-op
  cache calls, `DNSMessage.set_return_msg`, `EdnsOpt`.
- `dnswire.py`: every `rr_from_text` type is used by the module (A, AAAA, CNAME, TXT, SOA). `_NAME_LAYOUTS` is
  needed because chased answers are re-encoded. `Message.opcode`: candidate 13. `shlex`: candidate 22.
- `proxyv2.py`: used at two call sites; it re-parses addresses `proxy_endpoints` just produced (small duplication,
  not filed).
- Type-number tables exist three times (`dnswire.TYPE_*`, `unbound_shim.RR_TYPE_*`, the stub); rcode constants
  twice (`pfb_dns_proxy.RCODE_*`, `unbound_shim.RCODE_*`). Noted, not filed separately (part of 6 and 13).
- Test helpers: every public helper in `frontend_helpers.py`, `dot_helpers.py`, `frontend_constants.py` has a
  caller. `hang_guard.py`: candidate 16.
- `P/__pycache__/` in the checkout is untracked (`git ls-files` lists six files), not part of the change.

## 3. Outside my area

- `P/pfb_dns_proxy.py:447-448`: the socket is bound, then `chmod` 0600; between the two calls it has the umask's
  mode.
- `P/pfb_dns_proxy.py:399`: the chase always sets RD and drops the client's CD.
- `P/pfb_dns_proxy.py:258`: `_answer` builds flags without the rcode of `msg.rep.flags`; a module-replaced message
  whose flags carry NXDOMAIN would go out as NOERROR.

## Not checked

- 15 test files were read by name, docstring and selected bodies, not line by line: `test_connection_limits.py`,
  `test_dnswire.py`, `test_dot.py`, `test_frontend_e2e.py`, `test_integration_unbound.py`, `test_listen_errors.py`,
  `test_no_module.py`, `test_privilege_drop.py`, `test_proxyv2.py`, `test_safesearch.py`,
  `test_unbound_clause_shape.py`, `test_unbound_shim.py`, `test_upstream_observer.py`, `dot_helpers.py`,
  `frontend_helpers.py`. Vacuous assertions inside them are not ruled out.
- `CONTRIBUTING.md` (774 lines), `docs/misc/config-gateway.md`, `docs/misc/architecture-notes.md`,
  `UBIQUITOUS_LANGUAGE.md` and the other `.agents/policy/*` files were not read.
- Whether `pfb_unbound.py` and `pfb_dnsbl_regex_rules.py` are byte-identical to the base (no history in the checkout).
- Whether the skip-allowlist covers every parametrised id of `test_privilege_drop.py:255`.
- Unbound and pfSense source for the behaviours the docstrings cite (`error_encode`, `createResponse`,
  `interface.i`, `unbound.inc`); nothing was looked up online.
- Nothing was run: no test file, no linter.
