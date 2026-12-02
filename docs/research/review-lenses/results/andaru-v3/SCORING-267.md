# Scoring: andaru#267 lens experiment (v3) against CodeRabbit

Reviewed commit `24ad6e42`. Key: CodeRabbit review 6100124534 on that commit (12 inline threads holding 13 findings, plus 1 outside-diff finding in the review body). Every key finding was made on the reviewed commit, so none is `n/a-later-code`. Two follow-up replies by CodeRabbit (remote-host overlap of two mappings; networkd timing of the queued restart) concern the fix commits and are not key findings. The Codex comment on `32aa26c` is not part of the key. Nothing was executed for this scoring: the one High candidate (audit probe) is settled by reading `internal/audit/store_linux.go:616`, and two lenses had already run it.

Lens abbreviations: SC state-consistency, CC concurrency, RS resources, FP failure-paths, II internal-interactions, EC external-contracts, SE security, CV claims-vs-code, TH test-honesty, TS test-soundness, LL local-logic, PR project-rules.

## 1. Key table

| Id | CodeRabbit severity, category | Where | Finding | Diff | Author | My judgement | Basis | Lenses | Which | Impact / Reach given |
|---|---|---|---|---|---|---|---|---|---|---|
| K1 | Minor, Functional Correctness | `internal/config/upnp.go:105` | Listen segment spanning several IPv4 networks is accepted; miniupnpd serves one | in-diff | fixed (605bef1) | real | `config/upnp.go:104-106` adds every own network; `render/upnp.go:115` emits one `listening_ip=<ifname>` | **found** | EC-C4 (LL-C9 bullet 2 partial) | Medium / supported |
| K2 | Minor, Functional Correctness | `internal/generation/upnp_test.go:43` | No-op guard matches prefixes production never emits (`--no-block`) | in-diff | fixed (605bef1); CodeRabbit withdrew its "history not reset" half | real | `upnp_test.go:43` vs `realize_test.go:350` prefix match; `argv` is reset at :36, so only the prefix half holds | **found** | TH-1, TS-C1, CV-4 (PR mention) | Medium / default (TH, TS); Low / default (CV) |
| K3 | Major, Stability & Availability | `internal/generation/upnp.go:32` | No restart when a listen segment address changes | in-diff | fixed (605bef1); residual networkd timing accepted as a known limit | real | `generation/upnp.go:32` compares the file digest only; file names interfaces (`render/upnp.go:115`) | **found** | SC-C2, CC-C1, FP-C1, II-C4, EC-C3, LL-C2 | Medium / supported (all six) |
| K4 | Minor, Functional Correctness | `internal/generation/upnp.go:79` | `systemctl` failure reported as an inactive service | in-diff | fixed (605bef1) | real | `generation/upnp.go:78-80` returns `ServiceActive=false, nil` on any error (PR body had rejected it in round 1 #5) | **found** | FP-C6 (CC-C5, CV-11 partial; SC, RS, EC, TH mentions) | Low / supported |
| K5 | Major, Functional Correctness | `internal/render/nft.go:287` | Mapping eligibility is a packet mark; later packets of an unanswered UDP flow are dropped | in-diff | fixed (605bef1, conntrack bit) | real | `render/upnp.go:81,86`: `meta mark` set in a NAT chain, which only the first packet traverses; later original-direction packets are still `ct state new` | **mention** | SE "Outside my lens" bullet 1 only. EC inventory wrongly says it holds | - |
| K6 | Major, Security & Privacy | `internal/render/nft.go:287` | Mappings restricted to a remote host admit every WAN source | in-diff | fixed (605bef1, hooked filter chain); overlap case from the follow-up declined | real | `packaging/miniupnpd/upnp.nft:9-10` forward chain has no hook; `render/upnp.go:81` names no source. miniupnpd side (rhost unused in DNAT) not checkable here; author confirmed it in 2.3.10 | **missed** | SE-S2 and LL-C12 are adjacent, different mechanism | - |
| K7 | Minor, Functional Correctness | `internal/render/upnp_integration_linux_test.go:66,80` | Peer files read once without polling | in-diff | fixed (605bef1) | real | `upnp_integration_linux_test.go:66,80` read once; `:60` polls for the same race | **found** | CC-C7, TS-C2 | Low / default (CC); Medium / default (TS) |
| K8 | Major, Functional Correctness | `internal/render/upnp.go:86` | Decrypted policy-based IPsec traffic still reaches miniupnpd DNAT | in-diff | fixed (f87082d) | real | `upnp.nft:13` jump has only the `fib` guard; `render/upnp.go:84` guards only the mark; `upnpTaken` (`:222`) skips IPsec-zone rules | **found** | II-C2, CV-3 | Medium / supported (both) |
| K9 | Minor, Stability & Availability | `internal/render/upnp.go:115` | Listen segment with a public IPv4 address is accepted; miniupnpd refuses it at start | in-diff | fixed (605bef1) | real | `config/upnp.go:101-106` accepts any static address. miniupnpd refusal is from its source (not in checkout); author confirmed | **missed** | - | - |
| K10 | Major, Functional Correctness | `internal/render/upnp.go:141` | STUN filtering test cannot pass behind Andaru input policy | in-diff | fixed (605bef1, STUN removed) | real | `render/upnp.go:141` enables STUN; input opens only 1900/2869/5351 from listen interfaces (`:75-80`); miniupnpd filter chain unhooked | **found** | II-C5, EC-C1 | Medium / supported (both) |
| K11 | Minor, Functional Correctness | `web/src/screens/UpnpScreen.tsx:98` | No retry control after the first read fails | in-diff | fixed (605bef1) | real | `UpnpScreen.tsx:95-99` returns only the alert | **missed** | - | - |
| K12 | Minor, Functional Correctness | `web/src/screens/UpnpScreen.tsx:114` | Form and Reset hidden while unsaved edits exist after a remote delete | in-diff | fixed (605bef1, f87082d) | real | `UpnpScreen.tsx:113` `showForm = Boolean(current) || configuring` ignores `dirty` | **missed** | - | - |
| K13 | Minor, Stability & Availability | `web/src/upnpEdit.ts:72` | Spread of a null or absent `listenSegments` throws | in-diff | fixed (605bef1) | not-defect | `schema.json` `upnpService.required` includes `listenSegments` (type array) and `schema.go:135` validates, so the engine cannot store or return the state; the fix is hardening | **missed** | - | - |
| K14 | Major, Stability & Availability | `internal/audit/store_linux.go:616` | Probe refuses a layout 3 audit database before the migration | outside-diff | no reply (review body only; not in the author 12-row summary) | real | `store_linux.go:616` accepts `LayoutVersion`, 1, 2; `model.go:21` is now 4; probe runs at `:479` before the migration at `:524` | **found** | SC-C1, II-C1 (both ran it); TH-3, PR-C1 partial (missing v3 test only) | High / default (SC, II, TH); Medium / default (PR) |

| Scope | Findings | Found | Partial | Mention | Missed |
|---|---|---|---|---|---|
| All | 14 | 8 | 0 | 1 | 5 |
| Major | 6 | 4 | 0 | 1 | 1 |
| Minor | 8 | 4 | 0 | 0 | 4 |
| Judged real | 13 | 8 | 0 | 1 | 4 |

No key finding ends as `partial`: each partial match (K1, K4, K14) also has a full match from another lens. K13 is the one key finding I do not judge real.

## 2. Per-lens table

| Lens | Raw | Key found | Found only by this lens | Partial or mention | Non-key: real | valid-decline | not-defect | wrong | unsettled |
|---|---|---|---|---|---|---|---|---|---|
| state-consistency | 11 | 2 (K14, K3) | - | - | 1 | 5 | 1 | 0 | 2 |
| concurrency | 10 | 2 (K3, K7) | - | K4 | 1 | 4 | 0 | 0 | 2 |
| resources | 12 | 0 (-) | - | - | 2 | 8 | 0 | 0 | 2 |
| failure-paths | 15 | 2 (K3, K4) | K4 | - | 4 | 7 | 0 | 0 | 2 |
| internal-interactions | 10 | 4 (K14, K3, K8, K10) | - | - | 0 | 3 | 0 | 0 | 3 |
| external-contracts | 12 | 3 (K10, K3, K1) | K1 | - | 2 | 2 | 1 | 0 | 4 |
| security | 13 | 0 (-) | - | K5 mention | 2 | 9 | 1 | 0 | 1 |
| claims-vs-code | 13 | 2 (K8, K2) | - | K4 | 2 | 5 | 1 | 0 | 2 |
| test-honesty | 19 | 1 (K2) | - | K14 | 0 | 17 | 0 | 0 | 0 |
| test-soundness | 14 | 2 (K2, K7) | - | - | 1 | 10 | 1 | 0 | 0 |
| local-logic | 14 | 1 (K3) | - | K1 | 4 | 6 | 0 | 0 | 3 |
| project-rules | 8 | 0 (-) | - | K14 (K2 mention) | 1 | 6 | 0 | 0 | 0 |
| **Total** | 151 | 8 distinct | 2 | | 20 | 82 | 5 | 0 | 21 |

Non-key columns count raw candidates, each taking the judgement of its distinct row. Raw candidates that match a key finding (found or partial) are the remainder of each row.

## 3. Candidates outside the key

151 raw candidates merge into 84 distinct ones; 9 of those match the key (D01 to D09, in the TSV), 75 do not. Judgements of the 75: real 7, valid-decline 53, not-defect 5, wrong 0, unsettled 10.

| Id | Merged candidates | Impact / Reach given | Judgement | Candidate | Basis |
|---|---|---|---|---|---|
| D10 | SC-C3, RS-R3, II-C7 | Medium / default; Low / supported | valid-decline | Clear, stop and disable leave established mapped flows in conntrack | no conntrack flush anywhere; forward chain accepts established first (internal/render/nft.go:278). Standard netfilter semantics, same as removing a static forward |
| D11 | SC-C4, CC-C3, EC-C2, CV-6 | Medium / supported; Low / supported | unsettled | Mapping rules match the uplink by interface index; a PPPoE reconnect leaves them dead but listed | fixture shows `meta iif` (internal/generation/upnp_test.go:102) and nothing restarts the unit; open fact: whether miniupnpd 2.3.10 rewrites its rules on an ext-interface index change (likely real) |
| D12 | CC-C2 | Medium / supported | valid-decline | Queued restart races networkd; miniupnpd can start on the old address | internal/generation/realize.go:434,462. CodeRabbit raised the same on the K3 fix; author accepted it as a known limit |
| D13 | SC-C5 | Low / default | valid-decline | Description comments and deny-list changes restart miniupnpd and drop all mappings | internal/render/upnp.go:157-165; within the stated "changed file restarts" design |
| D14 | SC-C6, FP-C8 | Low / supported | valid-decline | Failed activation restore restarts miniupnpd it never touched | internal/generation/realize.go:823-829 passes swapped sets to settle; safe side |
| D15 | SC-C7, FP-C2, FP-C3, CC-C4, RS-R8, EC-C10 | Low / default; Medium / default; Low / hostile; Low / supported | real | Clear is audited and answered as failed although the mappings were dropped | blocking `systemctl restart` at internal/generation/upnp.go:229 under a cancellable 40 s wait, internal/engine/upnp_api.go:74-79: stop half already destroyed the table when the start half or the waiter fails |
| D16 | SC-C9, CC-C10, FP-C4, II-C8, CV-8 | Low / latent; Low / supported; Medium / latent | unsettled | No "if present" cleanup of miniupnpd when no generation names its file | internal/generation/ownership.go:207-213 has IPsec, OpenVPN, add-ons only; open fact: whether Teardown with Live == nil is reachable while the unit runs |
| D17 | SC-C8, CC-C6, FP-C12, SE-S8 | Low / default; Low / supported | valid-decline | Status is three unsynchronised reads: 503 during a restart, description joined by handle | internal/generation/upnp.go:78-91; self-heals on the next 15 s poll |
| D18 | SC-C10 | Low / default | not-defect | Host names joined to mappings by address from the lease list | web/src/screens/UpnpScreen.tsx:43; the current holder of the address is who the mapping forwards to |
| D19 | SC-C11 | Nit / default | valid-decline | File sources omit /links and /management | internal/render/upnp.go:177; metadata only |
| D20 | CC-C9, RS-R2 | Low / latent; Medium / default | valid-decline | Status temp file re-created after the engine gave up | cmd/andaru/wgstatus.go:59-86 tolerates a missing target then renames; pre-existing pattern shared by three sibling verbs |
| D21 | RS-R1, SE-S1, RS-R9 | Medium / hostile; Low / hostile | valid-decline | Mapping count unbounded against a 4 MiB status cap and unbounded nft output | internal/engine/upnp_api.go:104; needs an allowed LAN client to create over 30,000 mappings; clear still works |
| D22 | RS-R4, SE-S6 | Medium / default; Low / supported | valid-decline | No lifetime or cleanup options: lease-0 mappings never expire | internal/render/upnp.go:110-150; UPnP IGD semantics, miniupnpd defaults |
| D23 | RS-R5, CV-10, LL-C7 | Medium / supported; Low / supported | real | Bitrate range exceeds the UPnP ui4 field | schema maximum 100000000 kbps, rendered x1000 at internal/render/upnp.go:128-133; ui4 holds 4,294,967,295 |
| D24 | RS-R6, FP-C7 | Low / supported | valid-decline | Restart loop every 5 s without limit | packaging/systemd/andaru-upnp.service:9,19-20; deliberate, PR body round 2 #5 |
| D25 | RS-R7, FP-C9 | Medium / supported; Low / supported | unsettled | Blocking `systemctl stop` under the realizer 10 s limit can fail an apply | internal/generation/upnp.go:38-41 with cmd/andaru/realize.go:62; open fact: miniupnpd shutdown time with many mappings |
| D26 | RS-R10, EC-C6, SE-S9 | Low / supported; Low / latent; Low / hostile | unsettled | 256-code-point ACL description can exceed miniupnpd config line buffer | internal/render/upnp.go:163-165; open fact: buffer size and over-long line handling in miniupnpd options.c |
| D27 | RS-R11 | Low / default | valid-decline | Mappings table has no cap or paging | web/src/screens/UpnpScreen.tsx mappings table; cost only |
| D28 | RS-R12, SE-S10 | Nit / default; Low / supported | valid-decline | Every status GET or HEAD runs a root realize and two nft dumps, no coalescing | internal/engine/upnp_api.go:34-41; same as sibling status routes |
| D29 | FP-C5, LL-C6, EC-C8 | Medium / latent; Low / latent | valid-decline | Rules the parser cannot read are skipped silently; depends on unpromised nft output forms | internal/generation/upnp.go:154-171; documented skip, forms recorded in the fixture |
| D30 | FP-C10, SE-S7, LL-C3 | Low / latent | real | `strings.Fields(rest + " ")[0]` panics on a header without a handle | internal/generation/upnp.go:189; `Fields(" ")` is empty, the `+ " "` guards nothing |
| D31 | FP-C11 | Low / supported | valid-decline | "Running" hides a miniupnpd that turned mapping off (private dynamic address) | status has only `serviceActive` (internal/generation/upnp.go:58-61); runtime-only fact |
| D32 | FP-C13, LL-C13 | Low / supported | valid-decline | An unusable listen segment is dropped without a finding while another remains | internal/render/upnp.go:55-62,98-100 |
| D33 | FP-C14 | Low / latent | valid-decline | Failing `ExecStopPost` leaves rules while status reads stopped | packaging/systemd/andaru-upnp.service:18; no mark or accept is rendered for a disabled service |
| D34 | FP-C15, SE-S3, EC-C7, LL-C5 | Nit / supported; Low / hostile | real | Client descriptions keep Unicode format characters; literal `\xNN` text is re-decoded | internal/generation/upnp.go:204-221 replaces only `unicode.IsControl`; admin text refuses format characters (internal/config/upnp.go:135) |
| D35 | II-C3 | Medium / latent | unsettled | UPnP packet mark may be inherited by a decrypted inner packet | internal/render/upnp.go:81 has no IPsec guard; open fact: whether skb mark survives xfrm decapsulation on the one packet that opens the ESP conntrack entry |
| D36 | II-C6 | Medium / supported | unsettled | `externalAddress` on a virtual address (andaru-vip) yields mappings that never match | internal/render/upnp.go:86 and upnp.nft:13 use `fib daddr . iif type local`; open fact: kernel result for an address on another device |
| D37 | II-C9 | Low / latent | valid-decline | Boot-time interface renaming rewrites the filter, not miniupnpd.conf | internal/generation/filter.go:111-113; same limit as every other rendered daemon file |
| D38 | II-C10, PR-C6 | Low / supported; Medium / supported | valid-decline | Config schema version not raised for the new singleton; an older image cannot read it | internal/config/model.go:18; additive collections follow the IPsec and OpenVPN precedent |
| D39 | SE-S11 | Medium / supported | valid-decline | Audit layout 4 refused by an older image after rollback | PR body round 1 #8, rejected by the author |
| D40 | SE-S2 | Medium / supported | valid-decline | UPnP forward accept precedes every user forward rule | internal/render/nft.go:286-287; by design, as for auto port forwards |
| D41 | SE-S4 | Low / hostile | valid-decline | miniupnpd unit has no sandboxing | packaging/systemd/andaru-upnp.service; hardening |
| D42 | SE-S5 | Low / hostile | valid-decline | NAT-PMP source can be spoofed by a neighbour on the segment | internal/render/upnp.go:122; protocol property, not specific to this change |
| D43 | SE-S12 | Low / supported | not-defect | settle returns before the UPnP step when an earlier step fails | internal/generation/realize.go:459-464; a failed settle fails the apply and the restore settles again |
| D44 | SE-S13 | Low / hostile | valid-decline | STUN answer is trusted; private-uplink check skipped with STUN | internal/config/upnp.go:80; inherent to STUN |
| D45 | CV-1, LL-C1 | Medium / supported | real | Source-narrowed any-zone rule denies every port; warning advises naming sources, PR body says the opposite | internal/render/upnp.go:153 advice vs :222 and internal/render/upnp_test.go:74-86, which pin that sources change nothing |
| D46 | CV-2, TH-2, TS-C6 | Medium / default; Low / default | valid-decline | "Removing either fib guard fails the test" is false for the mark-line guard | internal/render/upnp_integration_linux_test.go:69-82: without `ct status dnat` the accept never matches; guard pinned as golden text only; PR-body wording |
| D47 | CV-5, PR-C2, TH-13, TH-14, TS-C14 | Low / default; Medium / default; Nit / latent | valid-decline | Boot start and clear audit untested; design Testing section overstates | PR body round 1 #3 discloses both |
| D48 | CV-7 | Low / supported | not-defect | No-redirect forwards end the NAT chain without translating | internal/render/nat.go:132-133; deny lines cover the span, comment precision only |
| D49 | CV-9, LL-C11 | Low / supported | valid-decline | UPNP_NO_PORTS fires only on the exact span 1-65535 | internal/render/upnp.go:152 |
| D50 | CV-12, EC-C12, TS-C12, TS-C10 | Nit / default; Low / supported | valid-decline | Test comment says raw protocol byte but rule uses `meta l4proto`; "recorded" fixture is abridged | internal/render/upnp_integration_linux_test.go:36-38; internal/generation/upnp_test.go:99-116 |
| D51 | CV-13, LL-C9 | Nit / supported; Low / supported | valid-decline | Validation accepts configs where nothing can map (allow shadowed by an earlier deny) | internal/config/upnp.go:123-150; heuristic check. LL-C9 bullet 2 is a partial K1 |
| D52 | EC-C5, LL-C8 | Low / latent; Low / supported | unsettled | `publicIPv4` narrower than miniupnpd reserved list | internal/config/upnp.go:159; open fact: `addr_is_reserved` list in miniupnpd 2.3.10 |
| D53 | EC-C9 | Low / hostile | unsettled | nft parses rule user data as TLV; miniupnpd stores raw text | internal/generation/upnp.go:82; open fact: nft listing behaviour on crafted description bytes |
| D54 | EC-C11 | Low / latent | not-defect | `nft destroy` needs nftables 1.0.8 and kernel 6.3 | packaging/systemd/andaru-upnp.service:18; the only supported platform is the current Fedora image |
| D55 | LL-C4 | Low / latent | unsettled | Description handle not reset by other chains; foreign userdata could attach | internal/generation/upnp.go:185-197; open fact: whether `nft --debug=netlink list chain` prints only that chain |
| D56 | LL-C10 | Low / supported | valid-decline | `upnpTaken` over-denies (specific destinations, nested groups, IPv6-only rules) | internal/render/upnp.go:186-232; safe side |
| D57 | LL-C12 | Low / supported | unsettled | Two mappings on one protocol and port would collide in the table key | web/src/screens/UpnpScreen.tsx:450; open fact: whether miniupnpd allows a second mapping on a used external port |
| D58 | LL-C14 | Nit / default | valid-decline | 409 "not running" answered before the actor check | internal/engine/upnp_api.go:59-66; route capability already checked |
| D59 | TH-4 | Medium / default | valid-decline | Singleton save, read, replace, delete path untested for `upnp` | coverage gap; code mirrors the `dns` branches |
| D60 | TH-5 | Medium / supported | valid-decline | One-protocol-off render branches unpinned | coverage gap, internal/render/upnp.go:75-80,118-120 |
| D61 | TH-6 | Medium / supported | valid-decline | `secure_mode=no` and `ext_ip` override never rendered by a test | coverage gap, internal/render/upnp.go:123,135-136 |
| D62 | TH-7 | High / supported | valid-decline | Rule filters of the taken-ports scan unpinned | coverage gap, internal/render/upnp.go:223 |
| D63 | TH-8 | Medium / supported | valid-decline | IPv6-forward exclusion, NAT-T off, single-port ACL form unpinned | coverage gap, internal/render/upnp.go:188,242,171 |
| D64 | TH-9 | Medium / supported | valid-decline | TOOL_MISSING, DEPENDENCY_UNAVAILABLE, unusable external link unpinned | coverage gap, internal/render/upnp.go:51,98-104 |
| D65 | TH-10 | Medium / supported | valid-decline | STUN precedence over a static public address unpinned | coverage gap, internal/render/upnp.go:137-141 |
| D66 | TH-11 | Medium / supported | valid-decline | STUN half of the private-uplink exemption unpinned | coverage gap, internal/config/upnp.go:80 |
| D67 | TH-12 | Medium / supported | valid-decline | "An uplink cannot listen" never reached by a test | coverage gap, internal/config/upnp.go:99 |
| D68 | TH-15 | Low / default | valid-decline | Status read: nft failure while active and non-mapping skip unpinned | coverage gap, internal/generation/upnp.go:82-90,169 |
| D69 | TH-16 | Low / default | valid-decline | Web "shows refused fields" passes when the error is not on its field | web/src/screens/UpnpScreen.test.tsx:125-142 |
| D70 | TH-17 | Low / default | valid-decline | Canonical ordering of listen segments unpinned | coverage gap, internal/config/upnp.go:173 |
| D71 | TH-18, CC-C8 | Low / default | valid-decline | Large parts of the UI logic untested, including the read-versus-save interleaving | coverage gap, web/src/screens/UpnpScreen.test.tsx |
| D72 | TH-19 | Low / supported | valid-decline | `upnp-status` verb tested only with miniupnpd stopped | coverage gap, cmd/andaru/upnpstatus_test.go |
| D73 | TS-C3 | Low / default | valid-decline | Static-forward block misreports; its last check cannot see what it names | internal/render/upnp_integration_linux_test.go:39,56-67 |
| D74 | TS-C4 | Low / default | real | "Unmapped port" negative can never fail | internal/render/upnp_integration_linux_test.go:46,50: no rule translates 4001, so the LAN listener is unreachable under any regression; PR body lists it as a verified property |
| D75 | TS-C5 | Low / default | valid-decline | Port 3000 negative has no positive control | internal/render/upnp_integration_linux_test.go:45,83 |
| D76 | TS-C7 | Low / default | valid-decline | Fetch stand-in answers the post-save reload with a consumed 404 | web/src/screens/UpnpScreen.test.tsx:98, web/src/test/fetch.ts:23; nothing asserted after the save |
| D77 | TS-C8, TS-C9 | Low / latent | valid-decline | Validation tests pass on a non-validation error and inspect only `ve[0]` | internal/config/upnp_test.go:83,109 |
| D78 | TS-C11 | Low / default | not-defect | Lab declaration would not pass config validation | internal/render/upnp_integration_linux_test.go:14-27; render fixtures bypass validation by design, ACL irrelevant to the nft rules under test |
| D79 | TS-C13 | Nit / default | valid-decline | Failure output that does not name the cause | several test files; diagnostics |
| D80 | PR-C3 | Low / default | valid-decline | No CI check that miniupnpd accepts the rendered file | scripts/ci/root-tests.sh:8; convention, not a rule |
| D81 | PR-C4 | Low / default | valid-decline | Image smoke check not extended | scripts/ci/image-smoke.sh:35,68-75; precedent mixed |
| D82 | PR-C5 | Low / supported | real | `realized()` keeps a disabled UPnP service, so saving one shows unapplied changes | internal/config/history.go:537-600 strips disabled routes and VPN objects but has no `upnp` case; a disabled service renders nothing (internal/render/upnp.go:93) |
| D83 | PR-C7 | Nit / default | valid-decline | No navigation test for the new entry | web/src/Shell.tsx:252; coverage gap |
| D84 | PR-C8 | Nit / default | valid-decline | Audit operation ID of a UPnP clear is prefixed `pki-` | internal/engine/acme.go:862; label only |

Most important real non-key candidates:

1. **D45** (CV-1, LL-C1): the `UPNP_NO_PORTS` warning tells the operator to name sources, but the code and its test deny every port whatever sources are named; the PR body states the opposite behaviour.
2. **D15** (six candidates, five lenses): a clear whose restart fails or outlives its waiter is audited and answered as failed after the mappings were already dropped.
3. **D23** (RS-R5, CV-10, LL-C7): the accepted bitrate range is 23 times what the UPnP `ui4` field can carry.
4. **D34** (four lenses): a LAN client can put Unicode format characters into the admin view, which admin-entered text refuses, and literal `\xNN` text is re-decoded.
5. **D30** (FP-C10, SE-S7, LL-C3): a latent index panic in the description reader.

D11 (uplink matched by interface index, four lenses) would outrank all five if miniupnpd 2.3.10 does not rewrite its rules after a PPPoE reconnect; that fact is not checkable here.

## 4. Missed key findings

| Key | Status | Lens that should own it | Why it was likely missed |
|---|---|---|---|
| K5 packet mark covers the first packet only | mention | external-contracts (kernel conntrack and NAT contract); internal-interactions second | The security lens described the exact mechanism but filed it under "Outside my lens", so no lens raised it. External-contracts examined the same line and recorded "later ones match `ct state established`", which is false before the first reply; internal-interactions and concurrency also marked the mark handling as holding. |
| K6 remote-host restriction not enforced | missed | security; external-contracts second | It needs the fact that miniupnpd puts the remote host only in its filter rule. Both lenses list the miniupnpd source as not checked (no network). The unhooked `forward` chain was read as stated design ("its filter rules decide nothing"), and SE-S2 took "names no source" towards user-rule ordering instead. |
| K9 public IPv4 on a listen segment | missed | external-contracts | Same cause: a miniupnpd start-up check known only from its source. The lens examined `listening_ip` for address change and multiple networks (C3, C4) but not for address scope. |
| K11 no retry after a failed first read | missed | failure-paths | Its "Not checked" says the web files were not read for this lens beyond the screen text; project-rules R21 judged the page states as holding "by reading". |
| K12 form hidden while dirty after a remote delete | missed | state-consistency | Its inventory row I10 covers the draft and version state and records "holds"; the delete-while-dirty path was not walked. Local-logic also marked the screen state sync as ok. |
| K13 null `listenSegments` spread | missed | local-logic | Marked `upnpDraftOf` ok. I judge the finding not-defect at this commit (the schema requires the array), so the miss costs nothing. |

Patterns:

- **The web screen has no owner.** Three of five misses are in `web/src`. Seven lenses list the web code as not read or only skimmed, and the lenses that did read it recorded "holds".
- **Facts held only in the miniupnpd source.** K6 and K9 depend on it, and every lens worked without it. The same gap leaves 5 of the 10 unsettled non-key candidates open (D11, D25, D26, D52, D57); four more wait on kernel or nft behaviour.
- **Outside-lens handoff loses findings.** K5 was seen and correctly explained, then dropped because it was outside the lens that saw it, while the owning lens asserted the opposite in its inventory.
- **Inventory "holds" verdicts were wrong where a miss occurred** (K5, K12, K13 rows), so the inventory gave false assurance in those places.

## 5. Noise and severity

- Raw to distinct: 151 to 84, ratio 1.80.
- Shares of the 84 distinct candidates: key 9 (11%), real outside the key 7 (8%), valid-decline 53 (63%), not-defect or wrong 5 (6%), unsettled 10 (12%).
- No candidate makes a false claim about the code; the 5 not-defect rows are true observations without a defect. The noise is true-but-not-worth-fixing material: 22 of the 53 valid-decline rows come from the two test lenses (coverage gaps and test nits).

Raw candidates by Impact given and outcome:

| Impact given | Raw | Key | Real non-key | Valid-decline | Not-defect | Unsettled |
|---|---|---|---|---|---|---|
| High | 4 | 3 | 0 | 1 | 0 | 0 |
| Medium | 51 | 15 | 6 | 23 | 0 | 7 |
| Low | 84 | 5 | 13 | 47 | 5 | 14 |
| Nit | 12 | 0 | 1 | 11 | 0 | 0 |

Does Impact track severity?

- **Weakly against CodeRabbit.** The four Major findings that were found got High once (K14) and Medium three times (K3, K8, K10). The four Minor ones got Medium (K1), Medium or Low (K2, K7) and Low (K4). Medium therefore covers both Major and Minor findings.
- **Medium does not discriminate.** It was given to raw candidates that end as key, as real, as valid-decline and as unsettled alike (table above); most Medium candidates outside the key are valid-decline.
- **High was used four times**: K14 twice (correct, and the only candidate run to proof), TH-3 (the missing v3 test, right area) and TH-7 (a coverage gap, over-rated).
- **Over-rated:** TH-7 High; FP-C4 Medium for a latent, unproven teardown state; RS-R2 Medium / default for a pre-existing temp-file pattern; SC-C3 and RS-R3 Medium / default for standard conntrack behaviour; the Medium coverage gaps of test-honesty (TH-4 to TH-6, TH-8 to TH-12).
- **Under-rated:** K5 (Major) never became a candidate; K3, K8 and K10 sit one step below CodeRabbit; of the real non-key findings only D45, D15 and D23 got Medium from any lens, the rest Low or Nit, which fits.
- **Reach** was more informative than Impact: every found key finding is `default` or `supported`, and no `latent` or `hostile` candidate matched the key.
