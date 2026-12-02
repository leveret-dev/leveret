# andaru#286 — lens experiment scored against CodeRabbit

Reviewed commit `6ffd27a1`. 12 lens reports, discovery stage. Key: CodeRabbit's two reviews of andaru-project/andaru PR 286 (10 + 4 inline comments, 13 folded Minor comments, 2 outside-diff comments). The Codex comment on `365760d` duplicates K25 and is not a key row. No inline thread has a reply; the author's responses are the verdict tables in the issue comments, and the author's own review-round tables (same comments) where a CodeRabbit Minor has no row of its own.

Probes run in a private copy (`miekg/dns` is not cached, so `rfc2136.go` was stubbed; copy deleted): `KeptDeclaration` on a recovery body with a ddns entry (N56), and 2,000 runs of `TestDDNSClientDialsTheFamily` (N74). Everything else is judged from reading.

Lens codes: SC = state-consistency, CC = concurrency, RS = resources, FP = failure-paths, II = internal-interactions, EC = external-contracts, SE = security, CV = claims-vs-code, TH = test-honesty, TS = test-soundness, LL = local-logic, PR = project-rules.

## 1. Key table

| ID | CR severity | CR category | Location | Finding | Diff | Author | My judgement | Lenses | By | Impact / reach given |
|---|---|---|---|---|---|---|---|---|---|---|
| K1 | Major | Stability & Availability | `internal/audit/model.go:21` | Probe refuses layout-4 audit DB before the migration runs | in | fixed (6ae4395) | real | **found** | II C1 | High / default |
| K2 | Major | Functional Correctness | `internal/ddns/api.go:75` | forceAfter + provider `Unchanged`: PublishedAt never moves, entry re-sent without end | in | fixed (c2cf0f5) | real | **found** | SC C1, RS C1, FP C1, CV C1 (probe), TH C1, LL C1 | High / supported |
| K3 | Major | Data Integrity & Integration | `internal/ddns/api.go:129` | Hetzner 201 with a still-running action is reported as published | in | fixed (4ff9dad) | real | **missed** | - | - |
| K4 | Major | Data Integrity & Integration | `internal/ddns/api.go:237` | Porkbun `editByNameType` rewrites every record of the name with the first one's TTL | in | fixed (4ff9dad) | real | **partial** | SC C9, LL C15 | Medium / supported; Low / supported |
| K5 | Major | Data Integrity & Integration | `internal/ddns/custom.go:112` | Combined Custom template naming one family still reports the other family published | in | fixed (4ff9dad) | real | **missed** | - | - |
| K6 | Major | Data Integrity & Integration | `internal/ddns/custom.go:140` | Custom request sent with an empty address placeholder for a family that has none | in | fixed (4ff9dad) | real | **found** | SC C2, FP C2, CV C2, LL C3 (mention: RS, SE) | High / supported (SC, FP); Medium (CV); Medium-High (LL) |
| K7 | Major | Functional Correctness | `internal/ddns/rfc2136.go:82` | TCP fallback resends the message without TSIG | in | fixed (d9d42ed) | real | **found** | EC C1, LL C2 | Medium / latent (EC); High / latent (LL) |
| K8 | Major | Security & Privacy | `internal/ddns/rfc2136.go:90` | Unsigned NOERROR reply accepted as published | in | fixed (d9d42ed) | real | **found** | SE C2, CV C12 (mention: TS) | High / hostile (SE); Low / hostile (CV) |
| K9 | Major | Data Integrity & Integration | `internal/engine/ddns.go:389` | Expired job marks no family failed, so nothing is re-sent when Current == Published | in | fixed (c2cf0f5), reproduced by author | real | **found** | SC C7, CC C2, FP C9, CV C4 (probe), LL C5 | Low-Medium (SC); Medium / supported (CC); Low (FP, CV); Medium / default (LL) |
| K10 | Major | Functional Correctness | `internal/host/links_linux.go:74` | Tentative and DAD-failed IPv6 addresses are eligible for publication | in | fixed (c2cf0f5) | real | **found** | EC C7, LL C16 | Medium / supported (EC); Low / supported (LL) |
| K11 | Minor | Data Integrity & Integration | `internal/engine/openapi.json:9718` | `DDNS_UNAVAILABLE` missing from the error-code enum | outside | no reply | real | **missed** | - | - |
| K12 | Minor | Functional Correctness | `internal/config/schema.json:7799` | TTL 1..86400 accepted for providers with higher minimums | in | fixed (1b29a4d, own review record) | real | **found** | RS C8, EC C5, LL C17 | Medium / supported (RS, EC); Low (LL) |
| K13 | Minor | Functional Correctness | `internal/ddns/custom.go:148` | Body escaping chosen from the unexpanded Content-Type header | in | no reply | valid-decline | **missed** | - | - |
| K14 | Minor | Security & Privacy | `internal/ddns/custom.go:198` | Encoded forms of a secret echoed by a Custom endpoint reach the persisted error | in | fixed (4ff9dad, own review record) | real | **found** | SE C3, CV C7, LL C9 (mention: SC, FP, II, EC, TH, PR) | Medium / supported (SE); Low (CV); Medium (LL) |
| K15 | Minor | Data Integrity & Integration | `internal/ddns/api.go:135` | Hetzner `set_records` drops the record's comment | in | fixed (699044c, own review record) | real | **found** | EC C8, CV C9 | Low / supported |
| K16 | Minor | Functional Correctness | `internal/engine/ddns.go:559` | A failed notification publish is not retried (lost clear; lost raise on a held entry) | in | no reply | real | **found** | SC C15 (clear), FP C8 (held raise) | Low / latent (SC); Medium / latent (FP) |
| K17 | Minor | Functional Correctness | `internal/engine/ddns.go:484` | `handle` applies a result without comparing the entry's hash | in | no reply | real | **found** | CC C8, SC C8 (last bullet) (mention: PR) | Low / supported |
| K18 | Minor | Functional Correctness | `internal/engine/ddns.go:448` | `LastCheck` set before the job is published | in | fixed (c2cf0f5, own review record) | real | **found** | SC C11, CC C7, FP C11, LL C11 (mention: RS, CV, PR) | Low / latent |
| K19 | Minor | Data Integrity & Integration | `internal/engine/ddns.go:199` | Ethernet uplink whose MAC is absent falls back to the configured link name | in | fixed (c2cf0f5, own review record) | real | **missed** | - | - |
| K20 | Minor | Data Integrity & Integration | `internal/engine/ddns.go:294` | A changed entry starts a second job while the first is in flight; late write wins | in | no reply | real | **found** | SC C3, CC C1 (mention: LL) | High / supported |
| K21 | Minor | Functional Correctness | `internal/engine/ddns.go:420` | One family's success resets entry-wide Failures and cancels the other family's retry | in | no reply | real | **found** | SC C13, FP C7, CV C14, LL C7 | Low / supported (SC, FP, CV); Medium (LL) |
| K22 | Minor | Functional Correctness | `internal/engine/ddns_test.go:282` | Test indexes `jobs[0]` and nil targets before guarding them | in | no reply | real | **found** | TS C5 | Low / latent |
| K23 | Minor | Functional Correctness | `internal/engine/openapi.json:8373` | `createDDNSEntry` carries OpenVPN's description | in | no reply | real | **found** | II C12 | Nit / default |
| K24 | Minor | Functional Correctness | `internal/ddns/rfc2136.go:61` | Mixed-case TSIG key name fails reply verification and holds the entry | in | fixed (d9d42ed, own review record) | real | **found** | EC C2, LL C6 | Medium / supported |
| K25 | Major | Security & Privacy | `internal/ddns/ddns.go:177 (at 699044c)` | Answer cut to 200 bytes before redaction leaves a secret's prefix | in (later commit; present at 6ffd27a: custom.go:198,202 + ddns.go:147) | fixed (0412f3d) | real | **found** | SE C3, LL C9 | Medium / supported |
| K26 | Major | Security & Privacy | `internal/ddns/ddns.go:313 (at 699044c)` | `pathEscape` form of a secret not redacted | in (later commit) | fixed (0412f3d) | n/a-later-code | **n/a** | - | - |
| K27 | Minor | Functional Correctness | `internal/engine/ddns.go:298 (at 699044c)` | Delegated private (ULA) /64 builds a host address that is published | in (later commit; present at 6ffd27a: engine/ddns.go:263) | fixed (0412f3d) | real | **missed** | - | - |
| K28 | Minor | Functional Correctness | `internal/engine/ddns.go:579 (at 699044c)` | A waiting check source is asked again after five minutes, not one | in (later commit) | fixed (0412f3d) | n/a-later-code | **n/a** | - | - |
| K29 | Minor | Functional Correctness | `internal/config/changes.go:1086` | `resolveReferences` has no `ddns` case: `@label` segments stay unresolved | outside (later review; present at 6ffd27a) | fixed (0412f3d) | real | **found** | II C4 | Medium / supported |

Basis and notes per key:

- **K1**: store_linux.go:616 accepts only LayoutVersion, 1, 2.
- **K2**: engine/ddns.go:419,505.
- **K3**: api.go:126-139 never decodes the action.
- **K4**: both name the fact inside a generic several-records candidate; neither states the overwrite of a second address and its TTL.
- **K5**: custom.go:108-113 copies the outcome to every family in `all`.
- **K6**: custom.go:128-141.
- **K7**: rfc2136.go:79-83 reuses `m`.
- **K8**: rfc2136.go:89 never checks reply.IsTsig().
- **K9**: engine/ddns.go:383-390,420.
- **K10**: links_linux.go:72-74 reads temporary, deprecated only.
- **K11**: ddns_api.go:75 emits it; no occurrence in openapi.json.
- **K12**: api.go:86,123,182,243.
- **K13**: custom.go:149-155; needs a placeholder that expands to a media type.
- **K14**: ddns.go:263-270 replaces the raw value only.
- **K15**: api.go:135-136 sends `value` only.
- **K16**: engine/ddns.go:559-562.
- **K17**: engine/ddns.go:470-484.
- **K18**: engine/ddns.go:448-450 vs :316-318.
- **K19**: engine/ddns.go:199-207; TH C5 names the branch only as untested.
- **K20**: engine/ddns.go:294-298,471; outbound runs 4 jobs with no per-entry order.
- **K21**: engine/ddns.go:516-522 with :420.
- **K22**: ddns_test.go:282-284.
- **K23**: `tunnelNetwork4` text on the ddns operation.
- **K24**: rfc2136.go:61,77; config/ddns.go:237.
- **K25**: snippet() runs before redact().
- **K26**: `pathEscape` and `secretForms` do not exist at 6ffd27a; the general gap is K14.
- **K27**: static branch excludes private at :266, delegated branch does not.
- **K28**: no waiting outcome at 6ffd27a: a failed check is `failed` and retried on the backoff (ddns.go:173-175, engine :420).
- **K29**: no `ddns` case among the switch arms.

### Totals

- 29 key findings; 2 are `n/a-later-code` (K26, K28).
- Overall: 27 scorable: found 20, partial 1, mention 0, missed 6.
- CodeRabbit Major: 11 scorable: found 8, partial 1, mention 0, missed 2.
- CodeRabbit Minor: 16 scorable: found 12, partial 0, mention 0, missed 4.
- Judged real: 26 scorable: found 20, partial 1, mention 0, missed 5. The one scorable key not judged real is K13 (valid-decline, missed).
- Three later-commit findings exist at `6ffd27a` and count: K25 (found), K27 (missed), K29 (found).

## 2. Per-lens table

| Lens | Raw | Key found | Found only by this lens | Non-key: real | valid-decline | not-defect / wrong | unsettled |
|---|---|---|---|---|---|---|---|
| state-consistency | 18 | 8 (K2, K6, K9, K16, K17, K18, K20, K21) | - | 3 | 6 | 0 | 1 |
| concurrency | 11 | 4 (K9, K17, K18, K20) | - | 2 | 5 | 0 | 0 |
| resources | 13 | 2 (K2, K12) | - | 3 | 6 | 1 | 1 |
| failure-paths | 17 | 6 (K2, K6, K9, K16, K18, K21) | - | 3 | 5 | 1 | 2 |
| internal-interactions | 13 | 3 (K1, K23, K29) | K1, K23, K29 | 4 | 3 | 1 | 2 |
| external-contracts | 17 | 5 (K7, K10, K12, K15, K24) | - | 3 | 6 | 2 | 1 |
| security | 10 | 3 (K8, K14, K25) | - | 2 | 6 | 0 | 0 |
| claims-vs-code | 24 | 7 (K2, K6, K8, K9, K14, K15, K21) | - | 9 | 8 | 0 | 0 |
| test-honesty | 21 | 1 (K2) | - | 15 | 5 | 0 | 0 |
| test-soundness | 12 | 1 (K22) | K22 | 5 | 6 | 0 | 0 |
| local-logic | 18 | 11 (K2, K6, K7, K9, K10, K12, K14, K18, K21, K24, K25) | - | 4 | 3 | 0 | 0 |
| project-rules | 7 | 0 | - | 5 | 2 | 0 | 0 |
| **Total** | **181** | | | | | | |

Non-key columns count raw candidates of that lens by the judgement of their distinct candidate. K4 is partial for state-consistency and local-logic and is not in the found column.

## 3. Candidates outside the key

181 raw candidates merge into 103 distinct ones: 20 match a key finding (section 1), 83 do not.

| ID | Merged from | Judgement | Impact given | Reach given | Candidate | Basis |
|---|---|---|---|---|---|---|
| N01 | RS3 EC17 SE5 CV5 | **real** | Medium|Low | default | Jobs with resolved secrets published durable into bus.db | engine/ddns.go:314 `publish(..., true)` vs outbound.go:132 rule for ACME; author made jobs non-durable (fbb40a7) |
| N02 | II2 SE1 PR1 | **real** | High | hostile | Add-on bus deny lists do not cover `ddns-update` / `ddns-result` | bus/addons.go:29-37 and addon/manifest.go:1136-1145 lack both roots; author fixed (fbb40a7) |
| N03 | SC5 II5 | **real** | Medium | default | Notification re-sent on every failure from the third on | engine/ddns.go:549 detail holds the count; notify.go:363-375 treats a changed detail as a change; author fixed (c2cf0f5) |
| N04 | SC6 CC5 CV6 LL8 | **real** | Medium|Low | supported | IPv6 pick by longest valid lifetime can alternate between two stable addresses | engine/ddns.go:241; author fixed (c2cf0f5, 039a5ad) |
| N05 | FP3 EC3 CV3 LL4 | **real** | Medium | supported | Clock skew (`dns.ErrTime`, BADTIME as NOTAUTH) is a stop answer | ddns/rfc2136.go:85,94; author fixed ErrTime (d9d42ed) |
| N06 | EC6 CV11 | **real** | Low | supported | `tsigKey` never checked as base64; decode error retried for ever | config/ddns.go:222-241, ddns/rfc2136.go:87; author fixed (1b29a4d, d9d42ed) |
| N07 | SC14 RS7 | **real** | Low | default | State file rewritten and fsynced on every pass, changed or not | engine/ddns.go:335; author fixed (c2cf0f5) |
| N08 | SC4 II6 | **unsettled** | Medium | supported | Topology read from the saved head, addresses from the live kernel | config/ddns.go:291-310 vs engine/ddns.go:177-194; depends on whether 'takes effect when saved' is meant to cover the segment's link and /64 |
| N09 | SC8 II9 | **valid-decline** | Low | default | Any edit (rename, description, enabled) resets state and lifts a hold | config/ddns.go:316-318 hashes the whole entry; engine/ddns.go:295 comment states the start-over rule |
| N10 | SC12 CC4 EC4 | **valid-decline** | Medium | latent|supported | Persisted wall-clock times have no clamp after a backward clock step | engine/ddns.go:384-385,398,426; needs a clock that ran ahead and was stepped back |
| N11 | CC3 RS2 SE4 FP15 | **valid-decline** | Medium|Low | supported|hostile | Four slots shared by all entries; expiry not re-checked after the slot wait | outbound/ddns.go:70-80; the late job fails at once on a dead context and the engine has already retried |
| N12 | RS6 EC13 SE9 | **valid-decline** | Low | default | New `http.Transport` per client call, never closed | outbound/ddns.go:38; bounded by the cloned 90 s idle timeout |
| N13 | RS9 FP10 SE10 LL10 | **valid-decline** | Low|Nit | default|hostile | Update now inside the 10 s limit answers 202 and audits success | engine/ddns.go:580-582, ddns_api.go:65-81; the docs and OpenAPI state this behaviour (CV inventory) |
| N14 | SC16 CC11 RS10 LL13 | **valid-decline** | Low|Nit | latent|supported | `forced` / `asked` never pruned; a forced send fires much later | engine/ddns.go:320,583-584; one map entry per ID, growth needs create+ask+delete |
| N15 | SC10 FP12 | **valid-decline** | Low | default|supported | A retried check sends to the provider although the address is unchanged | engine/ddns.go:420 with ddns/ddns.go:178; one extra idempotent update |
| N16 | FP6 II10 LL12 | **real** | Low | supported | Raised notice survives an entry change or a lifted hold, with stale text | engine/ddns.go:294-298 resets state without `tell(..., false)`; :585 same |
| N17 | II7 CV13 | **valid-decline** | Low | default | Notice links to `/services/ddns`, a route the web UI lacks | engine/ddns.go:35; PR body lines 60, 94 disclose the link and defer the screen to 1b |
| N18 | II8 PR3 CV24 | **real** | Low | supported|default | `secrets` missing from `safePointer`'s field list | config/schema.go:111: `apiToken`, `tsigKey` listed, their parent `secrets` is not |
| N19 | CC9 CV19 PR6 | **valid-decline** | Low | default|supported | Spec's prefix-change trigger (and per-provider forceAfter default) not implemented | engine/socket_linux.go:165,244; 60 s delay at most; author updated spec and plan (46f2403, 320d56e) |
| N20 | CV8 LL14 | **real** | Low | supported | Form bodies not escaped; path placeholders query-escaped | ddns/custom.go:154-165; author fixed (4ff9dad) |
| N21 | EC12 | **valid-decline** | Low | supported | A Custom `Host` / `Content-Length` header is silently not sent | ddns/custom.go:173-179 uses `req.Header.Set` |
| N22 | SE8 CV15 | **valid-decline** | Low | default|supported | Provider error text needs `status.read` in the status, `configuration.read` in the notice | engine/security.go:122, ddns.go:547,654; author rejected (adversarial 8) |
| N23 | CC6 | **valid-decline** | Low | default | Coordinator lock held across store read, `ip` and publishes | engine/ddns.go:279-288,461-476; bounded at 2 s and 10 s |
| N24 | CC10 TH17 | **real** | Medium|Low | default|supported | Outbound consumer's promises (4 at once, ordered acks, skips, deadline) have no test | outbound/outbound_test.go TestDDNSJobs sends jobs one after another |
| N25 | RS4 | **real** | Low | supported | Durable jobs pile up in the bus log while andaru-outbound is away | engine/ddns.go:314,383-390; removed with the durable flag (fbb40a7) |
| N26 | RS5 | **unsettled** | Medium | supported | Porkbun: whole zone downloaded per job; a zone over 1 MiB cannot be updated | dnsapi/dnsapi.go:216-231; depends on Porkbun's answer size for a large zone |
| N27 | RS11 | **valid-decline** | Low | latent | Answer caps turn a long answer into a wrong verdict | ddns/custom.go:192, ddns.go:225 |
| N28 | RS12 | **valid-decline** | Low | supported | In-order acks: a slow job makes finished jobs run again after a session end | outbound/order.go:18-30; repeats are idempotent |
| N29 | RS13 | **not-defect** | Nit | latent | Entry hash is 64 bits of SHA-256 | config/ddns.go:328; change detection, not adversarial |
| N30 | FP4 | **unsettled** | Medium | supported | Porkbun: a transient 400 on the domain lookup becomes a stop answer | dnsapi/dnsapi.go:223, ddns/api.go:205-207; depends on what Porkbun answers when it throttles |
| N31 | FP5 | **real** | Medium | latent | Link and prefix read failures are never logged; wrong cause shown for a delegated host | engine/ddns.go:179-182 stores the errors, nothing logs them; :262-270 |
| N32 | FP13 | **valid-decline** | Low | supported | A dead first check service is hidden by the fallback | ddns/ddns.go:204-210 |
| N33 | FP14 | **unsettled** | Medium | latent | A secret missing from the store is sent as an empty credential | config/ddns.go:324-325; depends on whether a resolved reference can outlive its secret |
| N34 | FP16 | **not-defect** | High | latent | No panic containment for a job goroutine | outbound/outbound.go; package convention, no panic path found by the lens itself |
| N35 | FP17 | **valid-decline** | Low | supported | Custom never produces a stop answer; permanent errors retried on the 5-minute backoff | ddns/custom.go every `failed(..., false)`; TestRunRedactsSecrets pins 401 as not a stop |
| N36 | SC17 | **valid-decline** | Nit | latent | A failed outcome with an empty error counts as a success | engine/ddns.go:510,516; no provider returns one |
| N37 | SC18 | **valid-decline** | Nit | latent | Unresolved-secret paths use the entry ID, not the index | config/ddns.go:321; only `len(Unresolved)` is read |
| N38 | II3 | **wrong** | Medium | supported | Restored entry with an unresolved secret cannot be saved again | `heldUnresolved` reaches `acmeRefAt` -> `acmeSecrets`, which has `case *ddnsEntry` (config/acme.go:154); path `/secrets/<name>` matches |
| N39 | II11 | **valid-decline** | Low | supported | Ethernet match omits `LinkType == "ether"` | engine/ddns.go:203; no kindless non-Ethernet device with a permanent MAC found |
| N40 | II13 | **unsettled** | Low | supported | New top-level `ddns` key with no schema-version bump (rollback) | config/model.go:377; depends on base's declaration schema refusing unknown root keys |
| N41 | EC9 | **not-defect** | Low | supported | Cloudflare PATCH sent with `content` alone | ddns/api.go:79-80; PATCH is the partial-update verb of that endpoint |
| N42 | EC10 | **unsettled** | Low | supported | Porkbun edit sent without `notes` / `prio` | ddns/api.go:233-237; depends on Porkbun keeping omitted fields |
| N43 | EC11 | **not-defect** | Low | supported | DigitalOcean `name` filter given the FQDN | ddns/api.go:164; the filter takes the fully qualified name |
| N44 | EC14 EC15 | **valid-decline** | Low | supported | 403 and DuckDNS `KO` are always stop answers | ddns/api.go:31-33, duckdns.go:60-62; Update now lifts a hold |
| N45 | EC16 | **valid-decline** | Low | default | `Public` misses some reserved ranges and rejects 6to4 / Teredo | dnsapi/dnsapi.go:57-73; list moved unchanged from ACME |
| N46 | SE6 | **valid-decline** | Low | latent|hostile | Engine stores a result's address and error unchecked and unbounded | engine/ddns.go:466-514; sender is the engine's own service and the request ID must match |
| N47 | SE7 | **valid-decline** | Low | hostile | A rogue RA can choose the published AAAA | engine/ddns.go:238-243; needs an on-link attacker on the uplink |
| N48 | CV10 | **valid-decline** | Low | supported | Validation accepts a host segment the engine never publishes from | config/ddns.go:189 vs engine/ddns.go:188,266; the entry waits, visible in status |
| N49 | CV16 PR5 | **real** | Low | default | Provider tests compare only the headers an exchange names, against 'exactly' | ddns/ddns_test.go:63-67 |
| N50 | CV17 TH10 | **real** | Low|Medium | supported | 'A secret left out of a replace is removed' has no test | config/ddns_test.go:90-131 asserts only a refusal |
| N51 | CV18 TH12 TH13 TH14 | **real** | Low|Medium | supported|default | Stated behaviours with no test: RFC 2136 TCP fallback, stops and defaults; API stop answers; audit in the handler | rfc2136_test.go:17 UDP only; ddns_api_test.go:22 `audits` nil; author added tests later |
| N52 | CV20 | **valid-decline** | Nit | - | PR body: '`status.read`, as every status route' is not true of ACME and VPN status | engine/system_api_test.go:64-80 |
| N53 | CV21 | **valid-decline** | Nit | - | PR body omits that Update now lifts a hold | engine/ddns.go:568,586 say so in code |
| N54 | CV22 | **valid-decline** | Nit | - | `objectIDPattern` gains `ovp`, undisclosed | cmd/andaru/ctl.go:42; author's proportionality record keeps and notes it |
| N55 | CV23 | **valid-decline** | Nit | supported | PR body: perFamily 'from the uplink's address' does not hold for a host source | engine/ddns.go:434-439 |
| N56 | PR2 | **real** | High | supported | Recovery copy (`KeptDeclaration`) is refused once a ddns entry has a secret | config/lan_closure.go:199-336 never drops or rewrites `ddns`; probe: view-form secret -> VALIDATION_FAILED, plain reference and no-ddns baseline pass |
| N57 | PR4 | **real** | Low | default | OpenAPI omits the 400 both new routes return | openapi.json lists 200/403/405/503 and 202/403/404/405/503; ddns_api.go:26,52 answer 400 |
| N58 | PR7 | **valid-decline** | Nit | default | Build paragraph in core-api.md not updated for miekg/dns | docs/dev/core-api.md:7; already stale at base |
| N59 | TH2 | **real** | High | default | No test covers the engine wiring (consumer, run loop, nudges, grants) | engine/socket_linux.go:144-261; coordinator tests call schedule/handle directly |
| N60 | TH3 TS8 | **real** | High|Low | default | `ParseLinks` new fields have no parser test | host/links_linux.go:72-74,152-153; no host test in the diff; author added links_linux_test.go later |
| N61 | TH4 | **real** | High | default | Scope and family filters of the address pick are unpinned | engine/ddns.go:232; fixture has no link-scope address |
| N62 | TH5 | **real** | Medium | default | Ethernet link mapping and `ddnsEntriesOf` family resolution untested | engine/ddns.go:198-216, config/ddns.go:302-310; author added TestDDNSEthernetUplinkByPermanentMAC |
| N63 | TH6 | **real** | Medium | supported | Regex quoting in `success.regex` is unpinned | ddns/custom.go:205; test values hold no metacharacter that changes the match |
| N64 | TH7 | **real** | Medium | hostile | `ddnsClient` no-redirect, local bind and proxy-off are unpinned | outbound/ddns.go:36,39,46-48 |
| N65 | TH8 | **real** | Medium | hostile | `unwrapURL` untested; the 'no secret in the error' assertions cannot fail | ddns/ddns.go:255-260; api_test.go:213, rfc2136_test.go:92 |
| N66 | TH9 | **real** | Medium | default | The entry half of the hash is unpinned | config/ddns.go:316-318; ddns_test.go:112-130 asserts the secret half only |
| N67 | TH11 TS2 | **real** | Medium|Low | supported|default | `refusedAt` matches the path only: several validation cases cannot fail alone | config/nat_test.go:55-62, ddns_test.go:64,68 |
| N68 | TH15 | **valid-decline** | Low | default | 'Left alone' tested for Cloudflare only; provider defaults unpinned | ddns/api.go:132,168-172,224-228 |
| N69 | TH16 | **real** | Medium | default | Coordinator decisions with no test (retry term, hold lift, disabled, deleted, waiting, unresolved) | engine/ddns.go:299-302,324-334,380-382,420,586; author added one test each (adversarial 5) |
| N70 | TH18 | **valid-decline** | Low | supported | Custom branches untested (`contains` mismatch, http allowed, CheckCustom cases) | ddns/custom.go:61-85,201 |
| N71 | TH19 | **valid-decline** | Low | latent | `Run` branches untested (unknown provider, bad address, forced check) | ddns/ddns.go:163,170-178 |
| N72 | TH20 | **valid-decline** | Low | supported | `validEnvelope` ddns cases only fed valid bodies | cmd/andaru/ctl.go:533-538 |
| N73 | TH21 | **valid-decline** | Low | supported | Validation branches untested (duplicates, service, interface ID, RFC 2136 shape) | config/ddns.go:139-148,175-182,228-239 |
| N74 | TS1 | **real** | Medium | default | `TestDDNSClientDialsTheFamily` is flaky | outbound_test.go:751-764 answers before reading the request; probe: 9 failures in 2000 runs |
| N75 | TS3 | **valid-decline** | Low | default | `TestDDNSJobs` synchronises with 300 ms sleeps | outbound_test.go:733-744; no failure in the lens's 600 runs |
| N76 | TS4 | **real** | Low | latent | RFC 2136 stand-in accepts unsigned updates and answers a bad key unlike a real server | ddns/rfc2136_test.go:23-37; it hides K8 |
| N77 | TS6 | **valid-decline** | Low | latent | `fake.net` client treats redirects unlike the real clients | ddns/ddns_test.go:84-86; no test sends a redirect |
| N78 | TS7 | **valid-decline** | Low | latent | Refusal test holds `http.DefaultClient` and a real host name | ddns/custom_test.go:80; network reached only on regression |
| N79 | TS9 | **real** | Low | latent | Delegated-prefix test bypasses `ddnsCoordinator.read` | engine/ddns_test.go:52,304-311; read() never runs with data |
| N80 | TS10 | **valid-decline** | Nit | latent | `<-ready` blocks if the test DNS server never starts | ddns/rfc2136_test.go:41-44 |
| N81 | TS11 | **valid-decline** | Nit | default | `TestCtlDDNS` shares four variables with the handler without a lock | cmd/andaru/main_test.go:650-656; ordered by the HTTP exchange |
| N82 | TS12 | **valid-decline** | Nit | default | Response bodies not closed; second assertion accepts any error | outbound_test.go:763-771 |
| N83 | LL18 | **valid-decline** | Nit | supported | Header JSON pointer not escaped; a regex can pass the check and fail at run time | ddns/custom.go:71,81 |

Counts: real 31, valid-decline 41, not-defect 4, wrong 1, unsettled 6.

Key-matched distinct candidates and their merges:

| ID | Merged from | Key | Candidate |
|---|---|---|---|
| D01 | SC1 RS1 FP1 CV1 TH1 LL1 | K2 | forceAfter + Unchanged answer loops without backoff |
| D02 | SC2 FP2 CV2 LL3 | K6 | Custom sends an empty address placeholder |
| D03 | SC3 CC1 | K20 | Entry change puts two jobs for one entry in flight |
| D04 | SC7 CC2 FP9 CV4 LL5 | K9 | Unanswered job is not retried; Update now lost; failure count stuck |
| D05 | CC8 | K17 | `handle` applies a stale result without a hash check |
| D06 | SC13 FP7 CV14 LL7 | K21 | One family's success clears the other family's failure state |
| D07 | SC11 CC7 FP11 LL11 | K18 | `LastCheck` advanced before the job is published |
| D08 | SC15 FP8 | K16 | Failed notification publish never retried |
| D09 | II1 | K1 | Audit layout 5 locks out a layout-4 database |
| D10 | II4 | K29 | `@label` segment references in ddns entries never resolved |
| D11 | II12 | K23 | `createDDNSEntry` description is OpenVPN's |
| D12 | EC1 LL2 | K7 | RFC 2136 TCP fallback unsigned |
| D13 | EC2 LL6 | K24 | Mixed-case TSIG key name |
| D14 | EC7 LL16 | K10 | Tentative / DAD-failed addresses eligible |
| D15 | RS8 EC5 LL17 | K12 | Schema admits TTLs the providers refuse |
| D16 | EC8 CV9 | K15 | Hetzner `set_records` drops comment (and other records) |
| D17 | SE2 CV12 | K8 | Unsigned DNS reply accepted; forged bad-signature reply holds the entry |
| D18 | SE3 CV7 LL9 | K14,K25 | Redaction misses encoded, truncated, overlapping and short secrets |
| D19 | TS5 | K22 | A missing job panics the test binary |
| D20 | SC9 LL15 | K4 (partial) | Several records of one name and type: only the first updated, any match is `Unchanged`, Hetzner replaces the set, Porkbun edits all |

Most important real candidates outside the key:

1. **N56** (project-rules C2): a stored recovery copy is refused once any ddns entry has a secret, so a factory reset cannot come up on `recovery/`. Confirmed by probe. No other reviewer, CodeRabbit and the author's own rounds included, reported it.
2. **N02** (internal-interactions C2, security C1, project-rules C1): add-ons may subscribe to `ddns-update/#` and publish `ddns-result/#`, which hands them every provider credential. The author fixed it in fbb40a7.
3. **N01** (resources C3, external-contracts C17, security C5, claims-vs-code C5): jobs with resolved secrets are written to `bus.db`. The author made them non-durable in fbb40a7.
4. **N03** (state-consistency C5, internal-interactions C5): every failure from the third on re-sends the notification to all channels. The author fixed it in c2cf0f5.
5. **N04** / **N05**: the IPv6 pick alternates between two stable addresses (fixed in c2cf0f5, 039a5ad), and clock skew holds an RFC 2136 entry for good (fixed in d9d42ed).

Also real and verified here: **N74**, the flaky `TestDDNSClientDialsTheFamily` (9 failures in 2,000 runs).

## 4. Missed and partial key findings

| Key | Owner lens | Why it was likely missed |
|---|---|---|
| K3 (missed) | external-contracts | The report says the Hetzner API rows 'match my memory' and lists every provider API as not checked against documentation; with no network, asynchronous actions were not known. |
| K4 (partial) | external-contracts | Its C10 examined `editByNameType` only for omitted `notes`/`prio`; state-consistency and local-logic noted 'Porkbun edits all' as one line of a generic several-records candidate and did not follow the consequence. |
| K5 (missed) | local-logic, state-consistency | Both stopped at the adjacent empty-placeholder defect (K6); local-logic's inventory records the combined outcome copy as 'intended', so the template that omits a family was not tried. |
| K11 (missed) | project-rules, internal-interactions | Six reports list `openapi.json` as not checked; project-rules compared response status lists (its C4) but not the error-code enum. |
| K13 (missed) | local-logic | Its C14 and security's note saw the `Content-Type` lookup only for duplicate-case header names; a placeholder inside the header value was not considered. Low value: judged valid-decline. |
| K19 (missed) | local-logic, internal-interactions | local-logic judged `link` equivalent to `fleet_local.go` ('same rule') and stopped; internal-interactions compared it with the models only for the `LinkType` condition; test-honesty C5 named the fallback as an untested branch, not as a defect. |
| K27 (missed) | local-logic, state-consistency | claims-vs-code C10 read both branches of `host` and noticed the private exclusion on the static one, but framed it as over-accepting validation; nobody compared the two branches for symmetry. |

Patterns:

- **Provider semantics need documentation.** K3 and the Porkbun half of K4 depend on API facts the offline reviewers marked as not checked. CodeRabbit cited the providers' docs for both.
- **Generated contract files went unread.** `openapi.json` and most of `schema.json` are in six 'Not checked' lists; K11 sits there. K23 was caught only because one lens read the operation's description.
- **Stopping at the first defect in a function.** K5 next to K6 in `custom.Update`, K27 next to the static branch in `host`, K19 inside `link`: each sits a few lines from code that a lens examined and passed.
- **'Equivalent to its model' accepted too early.** K19: the comparison with `fleet_local.go` ended the examination of `link`.

## 5. Noise and severity

- Raw to distinct: 181 raw, 103 distinct, ratio 1.76.
- Of the 103 distinct candidates: key 20 (19%), real outside the key 31 (30%), valid-decline 41 (40%), not-defect or wrong 5 (5%), unsettled 6 (6%).
- 17 of the 31 real non-key candidates are test gaps or test defects; 14 are production defects.
- One candidate is wrong: N38 (internal-interactions C3, rated Medium, 'likely'). The lens read `heldUnresolved` and missed that `acmeRefAt` covers `*ddnsEntry`.

Do Impact ratings track CodeRabbit's severities?

- Found Majors: K1, K2, K6 rated High; K7 and K8 rated High by one lens and Medium or Low by the other; K25 Medium. K9 and K10 were under-rated: K9 is Low in three of five lenses, K10 Low in one of two.
- Found Minors: mostly Low or Medium, which agrees. K20 is rated High by both lenses that found it, against CodeRabbit's Minor; the consequence (a stale record the engine believes current) supports Medium at least.
- The same defect gets different ratings from different lenses in 9 of the 20 key-matched candidates (D02, D04, D06, D08, D12, D14, D15, D17, D18). D17 spans High to Low.

Against my own judgement:

- Over-rated: N34 (High, not-defect: no panic path exists); N59, N60, N61 (High for missing tests; real, but Medium at most); N38 (Medium, wrong); N10 and N11 (Medium, valid-decline).
- Under-rated: N01 (Low in three of four lenses; the author changed the design for it); K9 as above; N18 is rated correctly Low; three lenses found it and the key does not hold it.
- Rated correctly and outside every other review: N56 (High, supported).
- Reach labels are consistent: every `hostile` label names an attacker (N02, D17, N47), and `latent` is used for publish failures and library edge cases.
