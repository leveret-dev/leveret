# Scoring: lenses v3 (discovery) on pfBlockerNG#3517, against baseline R11

Scope: 12 lens reports in this directory, 196 raw candidates. Answer key: `ai-harness-settings/docs/multi-model-review-stats/data/blind/R11` (48 issues; verdict = 2-of-3 judges, severity = median of the agreeing judges). The pool is the 46 issues with a `confirmed` (32) or `valid_declined` (14) majority; I22 and I39 had no majority and are listed but not counted. `external_candidates.json` is empty.

Method notes:

- Nothing was run. Every judgement below comes from reading the checkout at `8ce115ea` and the PR body.
- `found` needs the same mechanism in a numbered candidate. A pool issue seen only in an outside-lens line, an inventory row or a passing remark is `mention`.
- Candidate refs: SC state-consistency, CC concurrency, RS resources, FP failure-paths, II internal-interactions, EC external-contracts, SE security, CL claims-vs-code, TH test-honesty, TS test-soundness, LL local-logic, PR project-rules.
- Several candidates are compound (LL4 covers I4, I5 and I24; CL1 covers I37 and I38; TH16 covers I29 and I41). A compound candidate counts once as raw and once per issue it states.

## 1. Pool recall

**Overall (46): found 28, partial 4, mention 4, missed 10.** Strict recall 28/46 = 61%; found or partial 32/46 = 70%.

| Slice | n | found | partial | mention | missed | strict recall |
|---|---|---|---|---|---|---|
| major | 4 | 4 | 0 | 0 | 0 | 100% |
| minor | 21 | 16 | 2 | 1 | 2 | 76% |
| nit | 21 | 8 | 2 | 3 | 8 | 38% |
| confirmed | 32 | 21 | 3 | 3 | 5 | 66% |
| valid-declined | 14 | 7 | 1 | 1 | 5 | 50% |
| confirmed, minor or worse | 23 | 18 | 2 | 1 | 2 | 78% |

The baseline's own recall metric (confirmed, minor or worse) is the last row.

| ID | Sev | Status | Title | Verdict | Lens candidates | Impact/Reach given | Note |
|---|---|---|---|---|---|---|---|
| I1 | minor | confirmed | Buffered TCP/DoT frames block the event loop | **partial** | SE4 | Medium/hostile | SE4 says one client can stall the single loop, but through reply-parse CPU and handshake churn, not buffered frames that never yield. EC7 states 'drain() does not yield' without drawing the consequence. |
| I2 | minor | valid-declined | Observer reports can be forged by same-UID processes | **found** | SE11 | Low/latent |  |
| I3 | nit | valid-declined | Module docstring duplicates argparse help | **missed** | - | - |  |
| I4 | major | confirmed | Truncated upstream replies lose TC and are replaced by baked answers | **found** | LL4, II10 | Low/supported; Low/supported | Both rated it Low and 'suspicion'. Mention: CL outside-lens. |
| I5 | major | confirmed | Module-built UDP replies ignore the client's UDP size limit | **found** | LL4, II10, EC9, RS12 | Low/supported; Low/supported; Low/latent; Low/latent | Mentions: SC, FP, SE outside-lens. |
| I6 | minor | confirmed | DoT temporary-key I/O errors bypass DotConfigError | **found** | FP4, EC2, LL3 | Medium/latent; Medium/supported; Medium/latent |  |
| I7 | minor | confirmed | Tests rely on wall-clock ceilings and fixed sleeps | **found** | PR2, PR3, PR4, TS5, TS6, RS17, CC18, CC19, CC20 | Medium/default (PR2-3); Low (rest) | Mention: TH outside-lens. |
| I8 | nit | confirmed | Unused exports, dead code and injected names in unbound_shim.py | **partial** | PR13 | Nit/latent | PR13 flags the same PKT_AD/CD/TC names, but as 'not declared in the stub', not as unused. LL inventory notes default_ttl/question unused. |
| I9 | nit | confirmed | Unused TYPE_SRV and Message.opcode in dnswire.py | **missed** | - | - |  |
| I10 | nit | confirmed | Duplicate _free_port helper in integration test | **missed** | - | - | TS7 and RS outside-lens discuss the port race of the helper, not the duplication. |
| I11 | minor | valid-declined | Unbound access control bypassed by DNSBL decision order | **found** | CL11 | Low/hostile | Stated as 'known limit understated'. |
| I12 | major | confirmed | In-flight caps are global with no per-source fairness | **found** | SE1, SE2, CC4, CC5, RS2, RS6 | High/hostile (SE); Medium/hostile (CC); Medium, Low (RS) | Mention: FP outside-lens. |
| I13 | minor | confirmed | DoT transport lingers after the connection slot is freed | **found** | RS14 | Low/hostile | Suspicion only; asyncio shutdown timing listed under Not checked. |
| I14 | major | confirmed | No-reply warning is logged per query without rate limit | **found** | RS1, FP5, SE3, CL7, RS18 | High (RS1); Medium/default (FP5); Medium/hostile (SE3); Low-Medium (CL7) | Mentions: CC, EC outside-lens. |
| I15 | minor | confirmed | Clause-shape test depends on PHP file and private helpers | **partial** | TS20 | Nit/latent | TS20 has only the sibling-module import. The PHP-constant dependence is an outside-lens line in PR and TH. |
| I16 | minor | confirmed | Fresh-connection retry rule is unpinned | **found** | TH3, CL5 | Medium/default; Low/default |  |
| I17 | nit | valid-declined | TLS minimum-version line is unpinned | **mention** | - | - | TH inventory: 'TLS 1.2 minimum is an attribute check only'. test_dot.py:169 does assert it. |
| I18 | minor | confirmed | No-module mode relays zero-length upstream reply | **missed** | - | - | LL inventory judged the no-module path 'holds'. |
| I19 | nit | valid-declined | Observer socket permissions set after bind | **found** | SE10, CC16 | Low/latent; Low/hostile | Mentions: SC, RS, FP, TH outside-lens. |
| I20 | nit | valid-declined | Observer report flood runs callback on the event loop | **partial** | CC7, RS7 | Medium/supported | Same facts (one report per upstream response, handled on the single loop, no cap) but the stated consequence is report loss, not loop load. |
| I21 | nit | valid-declined | Frontend.stop does not cancel TCP handler tasks | **found** | CC11 | Low/latent | Mention: CL outside-lens. SC and FP inventories judged it harmless. |
| I22 | - | unadjudicated | Traceback meta-tests and hang-guard self-test are removable | **n/a (missed)** | - | - | Not in the pool: judges split three ways. |
| I23 | nit | valid-declined | Frontend.resolve re-parses the DNS header | **missed** | - | - |  |
| I24 | minor | confirmed | SafeSearch chase drops CD and EDNS context | **found** | LL4 | Low/supported | One clause of a three-part candidate. |
| I25 | nit | valid-declined | proxyv2 family check duplicates proxy_endpoints guarantee | **missed** | - | - |  |
| I26 | nit | confirmed | Boot and serve scaffolding duplicated across test files | **missed** | - | - |  |
| I27 | nit | valid-declined | test_no_module cap tests duplicate connection-limit tests | **missed** | - | - |  |
| I28 | nit | confirmed | Test-only seams shipped in production code | **mention** | - | - | Passing remarks only: CC2 ('on_ready is test-only'), TH5 (caps injected into Frontend). |
| I29 | minor | confirmed | Upstream socket closes are untested | **found** | TH16 | Low/latent | Half: lists upstream.close() at :550, not transport.close() at :629. |
| I30 | minor | confirmed | Observer non-blocking send is untested | **found** | TH2 | High/latent |  |
| I31 | minor | confirmed | Proxy-built reply flag bits are unpinned | **found** | TH12, TH21 | Low/default; Nit/default |  |
| I32 | minor | confirmed | CNAME rdata trailing bytes accepted and untested | **found** | TH14 | Low/hostile |  |
| I33 | minor | confirmed | Observer init_standard failure path is untested | **found** | TH17, PR10 | Low/default; Low/default |  |
| I34 | minor | confirmed | uninstall() callback clearing is untested | **mention** | - | - | TH inventory states it exactly (autouse fixture hides callbacks.clear()), but did not file it. |
| I35 | nit | confirmed | dnswire pointer-loop comment is inaccurate | **found** | CL14 | Nit/hostile | FP inventory R24 repeats the false comment as a verdict. |
| I36 | nit | confirmed | Supplementary-groups doc contradicts drop_privileges | **found** | CL4, EC12, LL12 | Low/supported; Nit/default; Low/supported |  |
| I37 | minor | confirmed | rc launch never passes --no-module | **found** | II4, CL1, CL2, FP3 | Medium/latent; Medium/default; Medium/latent; High/supported | Mention: TH outside-lens. FP3 adds an unverified crash-loop consequence (N27). |
| I38 | nit | confirmed | PR description places checkbox under the superseded design | **found** | CL1 | Medium/default | Mention: PR outside-lens. |
| I39 | - | unadjudicated | Resolver clause port 5354 conflicts with issue's 5353 | **n/a (inventory)** | - | - | Not in the pool. CL inventory: 'deviates, disclosed'. |
| I40 | minor | confirmed | Cap defaults are unpinned by tests | **found** | TH5 | Medium/default |  |
| I41 | minor | confirmed | bind() descriptor cleanup is unpinned | **found** | TH16 | Low/latent | Agreeing judges split minor/nit; counted as minor. |
| I42 | minor | confirmed | busy_port test flakes under parallel load | **found** | TS7 | Low/default |  |
| I43 | nit | confirmed | Empty qname guard mutant survives | **mention** | - | - | TH inventory: 'Empty qname is the one unlisted case (nit)'. |
| I44 | nit | valid-declined | Overload log flags reset only at zero in-flight | **found** | CC15, FP9, CL8 | Low/default (all three) | Also noted inside RS6; TH10 is the test side of the same line. |
| I45 | nit | valid-declined | Oversized --port produces OverflowError, not ListenError | **found** | LL8, FP11 | Low/latent; Low/latent | LL ran it. |
| I46 | nit | valid-declined | labels_to_text escapes fewer characters than Unbound | **found** | II14, SE7, CL6, LL10 | Nit/hostile; Low/default; Low/hostile; Low/hostile | LL10 extends it to the module's split('.') matching. |
| I47 | nit | valid-declined | Chroot documentation not exercised by Docker test | **missed** | - | - | SE8 is about the lost chroot confinement, a different claim. |
| I48 | minor | confirmed | Loopback-only assertion hides wildcard listeners | **missed** | - | - |  |

## 2. Per-lens table

Pool columns count `found` only (not partial). Non-pool columns count the distinct out-of-pool candidates (section 3) the lens contributed to.

| Lens | Raw | Pool found | Found only by this lens | Non-pool: real | valid-decline | not-defect | unsettled |
|---|---|---|---|---|---|---|---|
| state-consistency | 10 | 0 (-) | 0 (-) | 3 | 6 | 0 | 1 |
| concurrency | 22 | 5 (I7, I12, I19, I21, I44) | 1 (I21) | 5 | 8 | 0 | 2 |
| resources | 18 | 5 (I5, I7, I12, I13, I14) | 1 (I13) | 4 | 5 | 0 | 2 |
| failure-paths | 18 | 5 (I6, I14, I37, I44, I45) | 0 (-) | 4 | 9 | 0 | 2 |
| internal-interactions | 14 | 4 (I4, I5, I37, I46) | 0 (-) | 4 | 4 | 0 | 3 |
| external-contracts | 14 | 3 (I5, I6, I36) | 0 (-) | 1 | 6 | 0 | 4 |
| security | 15 | 5 (I2, I12, I14, I19, I46) | 1 (I2) | 1 | 5 | 0 | 2 |
| claims-vs-code | 16 | 9 (I11, I14, I16, I35, I36, I37, I38, I44, I46) | 3 (I11, I35, I38) | 1 | 4 | 1 | 2 |
| test-honesty | 21 | 8 (I16, I29, I30, I31, I32, I33, I40, I41) | 6 (I29, I30, I31, I32, I40, I41) | 6 | 8 | 0 | 0 |
| test-soundness | 20 | 2 (I7, I42) | 1 (I42) | 5 | 9 | 0 | 2 |
| local-logic | 14 | 7 (I4, I5, I6, I24, I36, I45, I46) | 1 (I24) | 4 | 5 | 0 | 0 |
| project-rules | 14 | 2 (I7, I33) | 0 (-) | 3 | 5 | 0 | 1 |
| **Total** | 196 | 28 distinct | 14 | | | | |

state-consistency found no pool issue; its ten candidates are all out of pool, three of them real (N01, N02, N03). Partial hits: security (I1), project-rules (I8), test-soundness (I15), concurrency and resources (I20).

## 3. Candidates outside the pool

89 distinct candidates after merging across lenses: **real 20, valid-decline 55, not-defect 1, wrong 0, unsettled 13.** No candidate made a false claim about the code; the nearest are one item of CL16 ('#3512' is the prototype issue) and PR5 (the test does fail on regression).

Of the real ones, nine are behaviour defects (N01, N02, N03, N15, N18, N29, N36, N38, N40), five are test gaps (N65 to N69), five are test-infrastructure faults (N22, N24, N56, N62, N77) and one is a project-rule nit (N59).

| ID | Merged candidates | Judgement | Impact/Reach given | Title | Basis |
|---|---|---|---|---|---|
| N01 | SC1, CC1, FP1, EC1 | **real** | High/supported | Listen address skipped at start is never bound later | `pfb_dns_proxy.py:230-239` skips with a warning; `pfblockerng.inc:4131-4144` restarts only when the rc text changes, so the same address string never triggers a rebind. The body's 'reaches the proxy on the next apply' does not hold for this case. Boot-order reach not verified. |
| N02 | SC2 | **real** | Medium/supported | Changed DoT port or certificate never reaches a running proxy | `pfblockerng.inc:4040` bakes only `--dot --pfsense-config`; `pfb_dns_proxy.py:724` reads config.xml once. The body says an apply restarts 'when the script changes'; the script does not change for these. |
| N03 | SC3, CC2 | **real** | Medium/default | 'Running' means a live pidfile, not a serving proxy | `pfblockerng.inc:12226` is `isvalidpid()` only; the proxy has no readiness signal beyond a log line (`pfb_dns_proxy.py:751`). PHP side, outside the Python scope. Mentions: FP, II outside-lens. |
| N04 | SC4, CC8 | **valid-decline** | Medium/latent | Observer socket is replaced and removed by path with no ownership check | True at `pfb_dns_proxy.py:437-444`, `:494-499`; needs a second proxy instance, which `rc_stop` and `daemon -P` prevent. |
| N05 | SC5 | **valid-decline** | Low/latent | DnsMsg holds a reply twice; an in-place edit of rep is lost | True at `unbound_shim.py:242-244`, `pfb_dns_proxy.py:258-260`; the shipped module replaces messages, never edits in place. |
| N06 | SC6 | **valid-decline** | Low/latent | RRset grouping depends on record order | True at `unbound_shim.py:210-216`; Unbound emits the covered set before its RRSIG. |
| N07 | SC7 | **valid-decline** | Low/latent | uninstall() leaves pfb_dnsbl_regex_rules in sys.modules | True at `unbound_shim.py:475-478`; only a second boot in one process (tests) meets it. |
| N08 | SC8 | **valid-decline** | Low/supported | Upstream-block reports lost while the proxy boots | Socket made after boot (`pfb_dns_proxy.py:745-747`); loss is disclosed in `pfb_upstream_observer.py:21`. |
| N09 | CC7, RS7, RS8, EC3, II11 | **unsettled** | Medium/supported | Observer reports silently lost under burst or above the Unix datagram size | Depends on FreeBSD `net.local.dgram.maxdgram` and `recvspace` on pfSense. Code facts hold: `pfb_upstream_observer.py:92-93` swallows OSError, `pfb_dns_proxy.py:95-97` accepts far more than a datagram may carry. Partial hit on pool I20. |
| N10 | FP14 | **valid-decline** | Low/supported | Observer swallows a permanent OSError with no log | Deliberate (`pfb_upstream_observer.py:92-93` comment); the EACCES case needs a proxy without `--user`, which the rc script never starts. |
| N11 | SC9 | **valid-decline** | Nit/default | udp_inflight not decremented for a task cancelled before its first step | True at `pfb_dns_proxy.py:572-573`, `:585`; only at stop, when nothing reads the counter. |
| N12 | SC10 | **unsettled** | Low/supported | Forwarding toggle on the Resolver page leaves observer and proxy stale | Needs: whether a Resolver-save hook calls `pfb_unbound_python()`. PHP, outside the reviewed scope. |
| N13 | CC3, RS9, EC6, CL9 | **valid-decline** | Medium/default | Boot and restart window: 'none is lost while the module boots' is overstated | Comment at `pfb_dns_proxy.py:207-208` holds only up to the socket buffer; the window itself is inherent in a restart. |
| N14 | CC6 | **unsettled** | Medium/default | List rebuild in the watcher thread competes for the GIL with every query | Needs a throughput measurement during `rebuild_and_swap`. |
| N15 | CC9, RS10, FP12 | **real** | Low/default | Shutdown can outlast the rc script's 5 s TERM-to-KILL budget | `pfb_unbound.py:3972-4024` joins three watchers in turn, each waking only on a 2.0 s kqueue timeout (`:550`), then two workers; the rc stop KILLs at tick 5 (`pfblockerng.inc` stop block). Likely; a timing run on FreeBSD would confirm. Mentions: EC, CL outside-lens. |
| N16 | CC10, FP16 | **valid-decline** | Low/default | SIGTERM handlers installed only after boot and listener start | True at `pfb_dns_proxy.py:754-757`; before boot completes there is nothing to flush. |
| N17 | CC12, RS4 | **valid-decline** | Low/supported | One slow query blocks every query pipelined behind it on a connection | True at `pfb_dns_proxy.py:537-546`; stated design ('answered one at a time', `:518`). |
| N18 | CC12, RS3, FP10, CL5, LL1 | **real** | Low/default | Timeout on a reused upstream TCP connection is retried, against the comment; --timeout is not the TCP bound | `pfb_dns_proxy.py:655-658`: `TimeoutError` is in the except tuple and only `reused` is tested, so a slow name is sent twice and waits 2x timeout. Comment at `:657` says 'nothing else does'. |
| N19 | CC13, SE13 | **valid-decline** | Low/latent | Upstream TCP drain() has no timeout | True at `pfb_dns_proxy.py:652`; needs Unbound to stop reading with more than 64 KiB pending. Mentions: LL, TH outside-lens. |
| N20 | CC14, EC10 | **valid-decline** | Low/latent | Synchronous print to the daemon(8) pipe on the event loop | True at `unbound_shim.py:78-80`; needs a stalled or dead supervisor. |
| N21 | CC17, EC7 | **valid-decline** | Low/latent | DoT upgrade relies on undocumented asyncio callback order | True at `pfb_dns_proxy.py:534-536`; EC7 verified it holds on the pinned 3.11. |
| N22 | CC21, RS16, TS17 | **real** | Low/latent | Hang alarm raises TimeoutError, which the code under test catches | `tests/dns_proxy/hang_guard.py:23` raises builtin `TimeoutError`; `pfb_dns_proxy.py:541,547,626,655` catch it; the itimer is one-shot. |
| N23 | CC22 | **valid-decline** | Low/default | No test forces any lifecycle overlap | Generic coverage gap; no specific defect shown. |
| N24 | RS15, LL14, TS8 | **real** | Low/default | running_proxy watchdog stays armed for the whole test body | `tests/dns_proxy/frontend_helpers.py:333,345`: the Timer is cancelled only in `finally`; docstring says it guards startup. |
| N25 | RS5, II9, EC5, SE14 | **unsettled** | Low/supported | 128-client cap exceeds Unbound's incoming-num-tcp | Needs Unbound's effective `incoming-num-tcp` on pfSense and its behaviour at the limit. Not set in the PR's clause. |
| N26 | RS11, FP2 | **valid-decline** | High/supported | Any other startup failure is a traceback and an endless 5 s relaunch | True at `pfb_dns_proxy.py:765-771`; the loop is the supervisor's `-r -R 5` and the exit is non-zero either way. Mentions: EC, II outside-lens. |
| N27 | FP3 | **unsettled** | High/supported | Proxy may be started with no pfb_unbound.py to boot | Needs: whether the abandoned-restore state can coexist with a `dnsbl_cache teardown` (PHP). Extension of pool I37. |
| N28 | FP6 | **valid-decline** | Medium/default | Unbound restart turns into instant SERVFAIL | True at `pfb_dns_proxy.py:608-610`, `:626`; deliberate fast fail, and the proxy restarts with Unbound anyway (`pfblockerng.inc:13538`). Mention: SC outside-lens. |
| N29 | FP7, II2, SE5 | **real** | Medium/supported | Unbound's silent drop (ACL deny, rate limit) becomes a SERVFAIL after 5 s | `pfb_dns_proxy.py:360-363`, `:380-382`: silence is always answered. The body's known limit covers block answers only. Rests on Unbound applying its ACL to the PROXYv2 source (not run). |
| N30 | FP8 | **valid-decline** | Medium/supported | DoT silently off, only the log says so | Deliberate and documented (`pfb_dns_proxy.py:44-46`, `:696-704`). |
| N31 | FP11, EC8, LL7 | **valid-decline** | Low/latent | Wrong reason text for a --listen value that fails name resolution | True at `pfb_dns_proxy.py:224` (LL ran it); PHP passes literal addresses only. |
| N32 | FP13 | **valid-decline** | Low/latent | A failing socket unlink in stop() skips module shutdown | True at `pfb_dns_proxy.py:498-499`, `:760-762`; the proxy owns the socket and its directory. |
| N33 | FP15, II8 | **unsettled** | Low/supported | MODDONE pass skipped when Unbound is silent; SafeSearch redirect lost | Needs: whether pythonmod runs MODDONE on an iterator failure and the module then redirects. Proxy half holds (`pfb_dns_proxy.py:361-363`; II8 probed). |
| N34 | FP17 | **valid-decline** | Nit/latent | Failed chdir leaves the shim installed | True at `unbound_shim.py:443-449`; the process exits. |
| N35 | FP18 | **valid-decline** | Low/n/a | Failure paths above have no test (omnibus) | A list of gaps for candidates judged elsewhere. |
| N36 | II1 | **real** | High/supported | DNSBL now decides before Unbound's local data and cache | `pfb_dns_proxy.py:353-358` runs `operate(NEW)` on every query; inside Unbound local-zone and cache answers never reach the module (it registers `reply_local`/`reply_cache` callbacks for them). A Host Override for a listed name is now blocked. Not in Known limits. Unbound order from knowledge, not run. Mention: LL outside-lens. |
| N37 | II3 | **valid-decline** | Medium/default | A lookup that takes Unbound over 5 s is now SERVFAIL | Documented `--timeout` (`pfb_dns_proxy.py:15`). Mentions: RS, CL outside-lens. |
| N38 | II5, LL2 | **real** | Medium/default | SERVFAIL relayed from Unbound is logged and counted twice | `pfb_dns_proxy.py:368-372` hands MODDONE a non-None return_msg, then `:411-413` fires `reply_servfail`; II5 probed two rows and two counts. |
| N39 | II6 | **valid-decline** | Low/default | cache and local rows vanish from dns_reply.log | Disclosed at `unbound_shim.py:7-10`. |
| N40 | II7, LL9 | **real** | Low/default | Type names missing from the table log as TYPEnn | `dnswire.py:35-57` lacks NAPTR, CAA, TLSA and others; log columns differ from Unbound-hosted mode. Cosmetic, one-table fix. |
| N41 | II12 | **valid-decline** | Low/latent | ensure_stderr_sink() leaves a root logging handler behind | True at `pfb_dns_proxy.py:104-108`; affects tests in one process only. |
| N42 | II13, EC14, LL11 | **valid-decline** | Low/latent | TXT rdata goes through shlex.split | True at `dnswire.py:340-344` (LL ran it); only the off-by-default legacy control path builds TXT. |
| N43 | EC4 | **unsettled** | Low/supported | DoT queries reach Unbound as plain TCP, so EDNS padding is lost | Needs Unbound `pad-responses` semantics behind `proxy-protocol-port`. |
| N44 | EC11, CL15 | **unsettled** | Nit/latent | sec_status_secure = 4 may not match Unbound | Needs the value pythonmod exposes (C enum has 5; `stubs/python/unboundmodule.py:138` argues 4). The module never uses the name. |
| N45 | EC13, LL13 | **valid-decline** | Low/latent | UDP socket lacks IPV6_V6ONLY and SO_REUSEADDR | True at `pfb_dns_proxy.py:213-219` (LL ran it on Linux); FreeBSD defaults to v6only and the launcher passes specific addresses. |
| N46 | SE6 | **valid-decline** | Medium/hostile | Any local process can speak PROXYv2 to Unbound on 5353 or skip DNSBL on 5354 | Inherent in the design; local processes on the firewall are trusted. Mentions: SC outside-lens, CL13. |
| N47 | SE8 | **valid-decline** | Low/default | Module and new parser run outside Unbound's chroot | Design; `pfb_dns_proxy.py:13` documents chdir only. A hardening regression worth disclosing. |
| N48 | SE9 | **valid-decline** | Low/latent | Without --user the proxy imports from an unbound-writable directory as root | The rc script always passes `--user unbound` (`pfblockerng.inc:4061`). |
| N49 | SE12 | **unsettled** | Low/hostile | IPv4-mapped sources are folded to IPv4 before the module's checks | Needs: whether FreeBSD delivers v4-mapped sources on these sockets. `pfb_dns_proxy.py:163-167`. |
| N50 | SE15 | **valid-decline** | Low/hostile | A test makes the module directory world-writable | True at `tests/dns_proxy/test_privilege_drop.py:183`; root-only test, temp directory. |
| N51 | CL3 | **unsettled** | Medium/default | PR evidence cites other commits than the reviewed head | Needs git history `7d2b3b7fa..8ce115ea7`; the snapshot has none. |
| N52 | CL10 | **valid-decline** | Low/default | 'Silence is a SERVFAIL' is false for non-QUERY opcodes | True at `pfb_dns_proxy.py:337-338`; Unbound answers NOTIMP, so only a dead Unbound meets it. |
| N53 | CL12 | **valid-decline** | Low/default | The only real privilege-drop tests skip unless run as root | True and disclosed in the allowlist comment. |
| N54 | CL13 | **not-defect** | Low/default | 'Cache ... sees the client' has no evidence | A wording point in a docstring; no behaviour claimed wrong. |
| N55 | CL16 | **valid-decline** | Nit/- | Small wording mismatches | Test name says 'clears_rd' but asserts RD copied (`test_frontend_e2e.py:95-98`): true. '#3512' is the prototype issue, so that item is not wrong. |
| N56 | PR1, TH7, TS1 | **real** | Medium/default | Two skipping test ids are missing from the skip allowlist | `tests/dns_proxy/test_privilege_drop.py:254-257` is a second `NEEDS_ROOT` parametrised test; `tests/skip-allowlist.txt:80-81` lists only the first test's two ids. |
| N57 | PR5, TS18 | **valid-decline** | Low/default | The watchdog is the test's only verdict; stuck paths report nothing useful | `tests/dns_proxy/test_hostile.py:231-237` does fail on regression (bounded `wait_for`); message quality only. |
| N58 | PR6 | **valid-decline** | Low/default | Tests with no assertion | `tests/dns_proxy/test_unbound_shim.py:151,180` assert 'does not raise'. |
| N59 | PR7 | **real** | Low/supported | Observer lacks `from __future__ import annotations` and type hints | `pfb_upstream_observer.py:24,47-80` against `.agents/context/lang-python.md:5`. Project-rule nit. |
| N60 | PR8 | **unsettled** | Medium/default | Strict mypy override `tests.*` probably does not bind these files | Needs a mypy run. Facts hold: no `tests/dns_proxy/__init__.py`, override at `pyproject.toml:203-206`. |
| N61 | PR9, TS3 | **valid-decline** | Medium/supported | Default suite hard-fails without Docker, network and openssl | Deliberate ('this must fail, not skip', `test_integration_unbound.py:140-146`). |
| N62 | TS4, PR9 | **real** | Medium/default | Test image is unpinned and cached by tag forever | `tests/dns_proxy/test_integration_unbound.py:43-48`: `debian:trixie-slim` plus unpinned apt, rebuilt only when the tag is absent (`:177`). |
| N63 | PR10, TH16 | **valid-decline** | Low/latent | Further branches with no test (boot init false, _task_done, error_received, install twice, unparseable chase reply) | Remainder of two compound candidates after pool I29, I33, I41; not measured. |
| N64 | PR11, PR12, PR14 | **valid-decline** | Nit/default | Repeated derivations, bare-string modes, small convention misses | True by reading (`dnswire.py:372-380`, `pyproject.toml:181`); style-level. |
| N65 | TH1 | **real** | High/latent | No test fails if the UDP in-flight counter is never decremented | `test_hostile.py:146-177` and `test_no_module.py:200-218` never send a query after the burst drains. |
| N66 | TH4 | **real** | Medium/hostile | Idle timeout on the message body is unpinned | Only `test_connection_limits.py:250` (client sends nothing) exists; `pfb_dns_proxy.py:540` has no test. |
| N67 | TH6 | **real** | Medium/default | No test binds or serves an IPv6 address | `::1` appears only in parsing and header tests (`test_frontend_e2e.py:386-396`, `test_proxyv2.py:30-34`); `pfb_dns_proxy.py:210` is unexercised. |
| N68 | TH8 | **real** | Medium/default | The rule for Unbound's error rcodes is unpinned | `pfb_dns_proxy.py:368-370`; no test feeds an upstream SERVFAIL through resolve(), which is how N38 survives. Mutation not run. |
| N69 | TH9 | **real** | Low/default | 'Warn once' is asserted after a single call | `tests/dns_proxy/test_upstream_observer.py:134-144` calls the callback once. |
| N70 | TH10 | **valid-decline** | Low/latent | Reset of udp_overloaded is unpinned | True by the test list; small, and pool I44 questions the reset itself. |
| N71 | TH11 | **valid-decline** | Low/default | --timeout default and its hand-off to Frontend are unpinned | Tests build `Frontend` directly (`test_frontend_e2e.py:50,407,459`); small. |
| N72 | TH13 | **valid-decline** | Low/default | Rrset grouping tested only with one RR per set | Not verified in full. |
| N73 | TH15 | **valid-decline** | Low/default | Record-count limit tested through arcount only | Not verified in full. |
| N74 | TH18 | **valid-decline** | Medium/default | No in-scope test asserts the module's watcher threads work inside the proxy | Covered by the live smoke the body cites; outside the default run. |
| N75 | TH19 | **valid-decline** | Low/default | No test lets the proxy write a real module log file | True by design of the fixtures (`conftest.py:44-46`). |
| N76 | TH20 | **valid-decline** | Nit/default | `"127.0.0.1" not in row` cannot fail | True at `test_frontend_e2e.py:173`; the positive assertion does the work. |
| N77 | TS2 | **real** | Medium/default | Docker image build runs inside the 60 s alarm | `tests/dns_proxy/test_unbound_clause_shape.py:85-88` builds in the test body; `hang_guard.py:20-27` covers the body. |
| N78 | TS9 | **unsettled** | Low/default | 10 s container-start bound under xdist load | Needs CI timing. |
| N79 | TS10 | **valid-decline** | Low/latent | Host-network containers leak on interruption | True at `test_integration_unbound.py:196` (`LogTail` outside the `try`); kill path only. |
| N80 | TS11 | **valid-decline** | Low/supported | Absolute AF_UNIX paths under tmp_path | Plausible with a long TMPDIR; not hit by default. |
| N81 | TS12 | **valid-decline** | Low/supported | Docker host assumptions | True; non-standard Docker setups only. |
| N82 | TS13 | **unsettled** | Low/latent | Tests can touch the real /var/log/pfblockerng | Needs: what `init_standard()` writes before the `pfb_log` patch (`conftest.py:44-46`) on a host that has the directory. |
| N83 | TS14 | **valid-decline** | Low/latent | Whole-stderr equality assertions | True; brittle only under debug modes. |
| N84 | TS15 | **valid-decline** | Low/supported | Root-only tests swap the interpreter silently | True at `test_privilege_drop.py:161-177`. |
| N85 | TS16 | **valid-decline** | Low/latent | Stand-in server threads die silently | True at `frontend_helpers.py:146-161`; needs a query the fake cannot parse. |
| N86 | TS19 | **valid-decline** | Low/latent | Nested pytest inherits the parent's environment | True at `test_hostile.py:245`. |
| N87 | RS12, LL6 | **valid-decline** | Medium/latent | Re-encoded reply over 65,535 bytes raises struct.error; _answer drops rcode bits | True at `pfb_dns_proxy.py:545`, `:258`; no shipped path reaches either. The TC part is pool I4. Mentions: FP, LL inventories, TH outside-lens. |
| N88 | RS13 | **valid-decline** | Low/latent | Private key can stay on disk if the process is killed during server_context() | True at `pfsense_dot.py:102-113`; a kill cannot be handled. |
| N89 | LL5 | **valid-decline** | Medium/latent | Stale relay survives _chase_cname | True at `pfb_dns_proxy.py:373-376`, `:414-415`; the shipped module always replaces the message before a restart. One-line fix. |

## 4. Missed, partial and mention-only pool issues

| ID | Verdict | Lens that should own it | Why it was likely missed |
|---|---|---|---|
| I1 | partial | concurrency (progress) or resources | Needed a run: the pool finding is a measured stall on Python 3.13 that does not occur on 3.11. EC7 read that `drain()` does not yield and stopped there; SE4 argued CPU cost instead. |
| I3 | missed | none | Cleanup nit. No lens has a duplication or 'could be deleted' obligation; the baseline got these from a simplification pass. |
| I8 | partial | none (project-rules closest) | Same gap: dead exports are nobody's obligation. project-rules saw the names through the stub rule only. |
| I9 | missed | none | Dead code nit, same gap. |
| I10 | missed | none (test-soundness closest) | Duplicate helper; test-soundness looked at the helper's port race, not at duplication. |
| I15 | partial | test-soundness (isolation) | Seen by three lenses, but project-rules and test-honesty pushed it to outside-lens and test-soundness filed only the import mode. |
| I17 | mention | test-honesty | Needed a mutation run; test-honesty could not run pytest. The test does assert the attribute, so the reviewer judged it pinned. |
| I18 | missed | local-logic (unpictured input) or failure-paths | Read but not seen: both lenses checked the `is None` branch at `pfb_dns_proxy.py:349` and passed it without picturing an empty reply. |
| I20 | partial | concurrency or resources | Both lenses followed the same path and argued the opposite consequence (reports lost), not event-loop load. |
| I23 | missed | none | Duplication nit, same gap as I3. |
| I25 | missed | none | Duplication nit; FP inventory R27 even notes the normalisation without calling the check redundant. |
| I26 | missed | none | Test scaffolding duplication, same gap. |
| I27 | missed | none | Duplicate tests, same gap. |
| I28 | mention | none (claims-vs-code closest) | Two lenses noted the seams in passing; no obligation says test-only parameters in shipped code are a finding. |
| I34 | mention | test-honesty | Stated exactly in the inventory but not filed, despite the 'report every suspicion' rule. A filing-threshold problem, not a detection one. |
| I43 | mention | test-honesty | Same: an inventory nit, not filed. |
| I47 | missed | claims-vs-code or test-honesty | claims-vs-code judged the chroot docstring 'holds' without checking what the Docker test exercises; failure-paths and security did not read the integration test. |
| I48 | missed | test-honesty | Needed a probe (a real wildcard listener). test-honesty read the file for its PHP dependence only; resources and failure-paths list it as unread. |

Patterns:

- **No owner for cleanup.** 9 of the 18 issues not found (I3, I8, I9, I10, I23, I25, I26, I27, plus mention-only I28) are dead code, duplication or test-only seams. All are nits. No lens carries that obligation.
- **Nothing was run.** All 12 reports are static. I1 needs a measurement, I17 and I48 a mutation or probe. test-honesty lost its mutation runs to the blind rule on `/root/.cache`.
- **Seen but not filed.** I34 and I43 sit in test-honesty's inventory; I15 was passed between three lenses as 'outside my lens'. The hand-off lines are not picked up by anyone.
- **Two real misses on read code.** I18 (empty upstream reply) and I47 (doc versus what the test exercises) were in files the owning lens read and marked as holding.
- **Unread files.** Most product lenses did not read the test files (SC, CC, RS, FP, II, EC, SE, CL and LL each list most of `tests/dns_proxy/` as unread), so test-side pool issues rest on three lenses.

## 5. Noise and severity calibration

Distinct candidates: 121 (32 pool issues hit as found or partial, 89 out of pool). 196 raw candidates collapse to 121, so about 38% of raw output is cross-lens repetition.

| Class | Count | Share |
|---|---|---|
| In pool (found or partial) | 32 | 26% |
| Real, out of pool | 20 | 17% |
| Valid-decline | 55 | 45% |
| Not-defect or wrong | 1 | 1% |
| Unsettled | 13 | 11% |
| **Pool or real** | 52 | 43% |

Of the 32 pool hits, 21 are confirmed issues found, 7 valid-declined found and 4 partial. Counting pool valid-declined with the out-of-pool valid-declines, about half of the distinct candidates are true but not worth a fix.

**Do Impact ratings track pool severity?** Only loosely. Reading High as major, Medium as major-to-minor, Low as minor, Nit as nit:

- Under-rated: **I4** (major) Low in both lenses, and filed as 'suspicion'; **I5** (major) Low in all four lenses. Both majors about SafeSearch replies were treated as edge cases.
- Rated right: **I12** (major) High in security, Medium in concurrency and resources; **I14** (major) High in resources, Medium in failure-paths and security, Low-Medium in claims-vs-code.
- Over-rated: **I30** (minor) High in test-honesty; **I38** (nit) Medium in claims-vs-code; **I37** (minor) High in failure-paths (through an unverified crash-loop), Medium elsewhere; **I6**, **I7**, **I16**, **I40** (minor) Medium; **I20** (nit, partial) Medium.
- Valid-declined nits (I19, I21, I44, I45, I46) were mostly rated Low rather than Nit.
- The same issue gets different ratings by lens: I12 ranges High to Low, I14 High to Low-Medium. Reach explains part of it (hostile versus default) but not the spread.
- Out of pool, five candidates were rated High: N01 and N36 (real), N65 (a real test gap), N26 (valid-decline) and N27 (unsettled). High is not a reliable filter on its own.

