# andaru#267, lens `cleanup`: discovery report

Method: read the PR body and the whole diff except `openapi.json`, the render golden/fixture files and
`UpnpScreen.test.tsx` (see "Not checked"); searched the checkout for every added unit's users and for existing code
doing the same job. Nothing was run. The pre-walk subagent ran and its list was used as a cross-check (it added
nothing my own search had not found; its entries 16 and 24 name things that do not exist, `upnpAPIPrefix` and an
`upnp: boolean` capability).

## 1. Candidates

| # | Reach | Confidence | Where | What is wrong | Scenario | Consequence | Reasoning / what would settle it |
|---|---|---|---|---|---|---|---|
| 1 | default | sure | `internal/render/upnp.go:171-173` (written), `internal/generation/upnp.go:32` (digest compare) | An ACL rule's `description` is rendered into `miniupnpd.conf` as a `# …` comment line. miniupnpd reads no comment, so the value is written and never read, yet it is part of the file whose digest decides the restart. | Administrator edits only the description of an ACL rule (or adds one) and applies. | The file's digest changes, `upnp()` restarts miniupnpd, and every active mapping is dropped, for a change with no effect on the daemon. The PR's stated need is "mappings survive any apply that leaves `miniupnpd.conf` unchanged"; this unused output defeats it. | Traced: `upnp()` → `lines = append(lines, "# "+rule.Description)` → `r.file(UPnPConf…)` → `placedDigest(prev) != placedDigest(next)` → `restart --no-block`. The same holds for the other comment lines, but those are constant. |
| 2 | default | likely | `internal/render/upnp.go:151-158`, `upnpTaken` `:183-255`; golden `internal/render/testdata/upnp.golden:23` (`deny 53 …`) | `deny` lines are emitted for taken ports below 1024, but every `allow` line is rendered with external ports `1024-65535` (`:166`) and the list ends in deny-all, so no mapping below 1024 can ever be granted. Those lines handle a scenario that cannot occur. | Any config with a static forward or firewall rule on a port < 1024 (53, 80, 443, 22). | Dead lines in the rendered file; and each such rule edit changes the file's digest and restarts miniupnpd (drops all mappings) for no change in behaviour. The PR's verification "port 80 is refused" proves nothing about the deny line: 80 is refused without it. The code itself already relies on this (IPsec port 500 is not denied, only 4500). | Rests on miniupnpd's first-match permission semantics (documented in `miniupnpd.conf`, and stated in the design doc: "ports below 1024 are never mapped"). Settle: render a config with only a port-80 forward and diff miniupnpd's answers with and without the line. |
| 3 | default | sure | `internal/config/upnp.go:155-166`, `internal/render/upnp.go:272-283` | `publicIPv4` exists twice, byte for byte (the render copy's comment says "is config's test"), and both duplicate `acme.Public` (`internal/acme/dns.go:151-183`), whose IPv4 prefix list is identical. `internal/config` already imports `internal/acme` (`internal/config/acme.go:16`). | A reserved range is added to one list only. | Validation and rendering disagree on "public": config accepts an uplink address that render does not emit as `ext_ip` (or the reverse), so miniupnpd takes the interface's first address and maps nothing, with no finding. | `publicIPv4(a)` ≡ `a.Is4() && acme.Public(a)`. Three copies of one table. |
| 4 | default | sure | `internal/engine/upnp_api.go:59-62`, `internal/generation/upnp.go:225-228` | "Is miniupnpd running" is checked twice on the clear path by two mechanisms: the engine first runs a whole `realize upnp-status` (transient unit, temp file, `systemctl is-active`, two `nft` listings, JSON round trip) and uses only `ServiceActive`; then `realize upnp-ctl clear` runs `is-active` again. | Every `POST /api/v1/upnp/mappings/clear`. | Two realize runs and two nft listings per clear to read one boolean that the verb re-reads anyway; and two answers for one state: stopped is `409 UPNP_NOT_RUNNING` when the pre-check sees it, `502 UPNP_CONTROL_FAILED` plus a failed audit row when it stops in between or the status read fails (the PR's round-2 finding 8 records this split). A smaller construction: let the verb report "not running" (exit code) and drop the pre-read, or drop the verb's check. | Read both paths end to end. |
| 5 | latent | sure | `internal/generation/upnp.go:145-150` (branch), `internal/generation/upnp_test.go:133-136`, `internal/render/upnp_integration_linux_test.go:37-39` | The `meta l4proto` branch of `ParseUPnPMappings` has no producer: miniupnpd 2.3.10 emits the raw `nh,72,8` payload match (the recorded fixture, and the branch's own comment: "should miniupnpd ever…"). It exists for a unit test and for a future that is not stated as a need. | None in production. | Unreached code plus a test for it. The integration test adds its hand-written rules in exactly this never-produced form while its comment says "it matches the protocol byte raw", so the kernel test does not exercise the rule shape miniupnpd writes. | Added for review finding 5 ("parser depended on the raw protocol-byte form"). |
| 6 | supported | likely | `internal/config/upnp.go:42-51`; existing `internal/config/lan_closure.go:33`, `internal/render/nat.go:258-262`; web `web/src/upnpEdit.ts:30-41` | A fourth and fifth spelling of "this segment is an uplink". `ipv4Uplink` differs from the two existing ones (PPPoE counts only when IPv4 mode is not `none`), although `render.uplink`'s comment says the conditions are the same as config's. The web copies (`isUpnpExternal`, and the inline IPv6 test in `isUpnpListener`, which the PR's own review notes duplicates `trafficFlow`) are two more. | PPPoE segment with IPv4 `none`. | Outbound NAT and the management-LAN check call it an uplink, UPnP validation does not; the next change to the rule has five places to find, and the UI offers or hides segments differently from what the engine accepts. | Settle: decide whether the `!= "none"` refinement belongs in the existing predicate; if yes there is one helper, if no the new one is the odd one. |
| 7 | default | likely | `web/src/upnpEdit.ts:43-54` (`ipv4Network`), `:112` (`integer`) | `ipv4Network` re-implements IPv4 CIDR parsing that `web/src/dhcpEdit.ts` already has (`parseIpv4Cidr`, exposed through `servedIpv4(segment)`, which returns `subnet`); `integer` re-implements `parseDecimalInt` (`dhcpEdit.ts:91`), which `upnpEdit.ts` could import beside `newRowKey`. | — | Two CIDR parsers with different edge behaviour in one UI. | I read `servedIpv4`'s signature, not its body; settle by checking that its `subnet` is the masked network string. |
| 8 | default | sure | `web/src/types.ts:1099` (`Snapshot.value.upnp`) | Added field with no reader: the screen takes the service from a separate `api.upnp()` request, and nothing else in `web/` mentions `upnp`. | — | Unused declaration; or, read the other way, a second request for data the snapshot the screen already loads (`api.config()`) carries, apart from the version. | `git grep` over `web/` outside the five touched files returns nothing. |
| 9 | latent | sure | `cmd/andaru/realize.go:94,138-141`, `internal/engine/socket_linux.go:321`, `cmd/andaru/help.go:69,104`, man page | `upnp-ctl` takes an action argument that has exactly one legal value, `clear`, always passed by its one caller. A parameter always given the same value, with its own usage check and test rows. | — | Extra verb grammar, validation branch and docs for a choice that does not exist. `upnp-clear` with arity 0 serves the need. | Mirrors `ipsec-ctl A C`, where A really varies. |
| 10 | latent | sure | `internal/engine/upnp_api.go:19,50-51,87-112` | (a) The `default:` 404 branch is unreachable: `api.go:200` routes only the two exact paths here and both are matched above. (b) `runtime()` is the fourth copy of the same 20-line function (`ipsec_api.go:178`, `openvpn_api.go:325`, `wireguard_api.go:381`), differing in a type, a file prefix and a timeout; `upnpWait` is the third `40 * time.Second`. (c) The `a.status == nil || a.stateDir == ""` guard has no production caller that leaves them unset (`socket_linux.go:319` sets both). | — | Copy-paste growth; a fix to one `runtime()` (for example the temp-file handling) misses the others. | Follows the siblings' pattern; a generic `readRealizeStatus[T]` would hold it once. |
| 11 | latent | likely | `internal/render/upnp.go:13` (`UPnPConf`), `internal/generation/upnp.go:14-16`, `packaging/systemd/andaru-upnp.service:7,16`, `packaging/miniupnpd/upnp.nft` | The path `/run/andaru-upnp/miniupnpd.conf` is declared in two Go packages and the unit; the chain name `prerouting_upnp` in `generation.upnpChain`, as a literal in `render/upnp.go:147`, in `upnp.nft` and inside the `"inet miniupnpd "+upnpChain` parser prefix. `render.UPnPConf` is exported but used only inside `render` and its test. | Renaming either in one place. | Renderer writes a file the realizer does not start on (`find(to, upnpConf)` misses, miniupnpd is silently never started), or status lists a chain that does not exist (`503`). | Settle: check whether the sibling files (`unboundFile`, `ipsecConf`) are also declared per package; if so this is house pattern, and only the needless export remains. |
| 12 | latent | suspicion | `internal/generation/upnp.go:97` | `ParseUPnPMappings` is exported; its only callers are `ReadUPnPStatus` in the same package and that package's test. | — | Wider API than used. | `ParseSwanctlSAs` and `ParseWireGuardDump` are exported too; settle by checking whether those have callers outside `generation`. |
| 13 | default | sure | PR body ("Static port forwards are not a conflict"), `internal/render/upnp.go:180-182` (doc comment) vs `:236-241`; `docs/superpowers/specs/2026-11-28-upnp-natpmp-design.md` "Testing"; `web/src/changes.ts:63`; `web/src/api.ts:348`; `cmd/andaru/help_test.go:32,48`; `internal/audit/sqlite.go:191-194`, `internal/audit/migrate_v2_test.go:38`; `internal/render/upnp_integration_linux_test.go:37` | Text that describes an earlier state: (a) the PR body and `upnpTaken`'s comment list forwards, rules, WireGuard and NAT-T but not the OpenVPN server ports the code also denies; (b) the design doc's Testing section claims tests for boot, capability gates, audit and change attribution, none of which exist (the PR body itself says boot start and the audit row are untested), and says "deny lines for … WireGuard/IPsec ports" for the golden, which holds neither; (c) `changes.ts` comment and `singletonVersion`'s union still list three singletons; (d) `help_test.go` still asserts `Singletons: management, nat/outbound, dns` by prefix, so the new `upnp` entry is not pinned; (e) `migrateAuditV2` and its test file now migrate v1-v3 to v4 under a v2 name, the test's failure text still says "lacks the v3 actions", and the rewritten comment leaves "while" on a line of its own; (f) the integration test comment says the rules match "the protocol byte raw" above rules that use `meta l4proto`. | Reader relies on the text. | Reviewer or maintainer believes boot start and audit are covered, or that OpenVPN ports can be mapped. | Each checked against the code. |
| 14 | default | sure | `internal/config/schema.go:48` and `:111` | (a) The capacity hint is raised 25 → 26 while the literal now holds 27 entries (it was already one short). (b) `listenSegments` is appended to the `safePointer` field list although the token is already in it (after `http01`). | — | Harmless: a wrong hint and a duplicate token. Reported because the lens asks for each edit to be needed. | Counted the map literal. |
| 15 | supported | suspicion | `packaging/miniupnpd/upnp.nft:6-7,18-21`; `internal/generation/upnp.go:32` | (a) `table inet miniupnpd {}` + `delete table` is the pre-`destroy` idiom, while the unit two files away uses `nft destroy table` and already removes the table in `ExecStopPost`; one `destroy table inet miniupnpd` line does the job. (b) The hooked `postrouting` chain at `srcnat + 1` runs after Andaru's own source NAT; if Andaru's masquerade is terminal for uplink traffic, `postrouting_upnp` never sees a packet and the hook is dead weight (the PR lists "PCP PEER rules relative to Andaru's masquerade order" as not checked). (c) `placedDigest(prev) == ""` handles a previous file with neither stored digest nor data; I found no path that gives `upnp()` such a `from` together with a wanted file. | (b) PCP PEER request. (c) none found. | (b) A mechanism that is paid for and does nothing, and PEER mappings that silently do not work. (c) An unreachable branch; if reachable, every apply restarts miniupnpd. | (b) settle by reading Andaru's `postrouting` chain for a verdict on uplink traffic and miniupnpd's PEER rule; whether miniupnpd requires the chain to exist rests on memory. (c) settle by listing how `placed` values without `sha256`/`data` are built (`r.live(p)` in `Teardown` is "paths only", but there the file is not wanted). |

## 2. Inventory

Obligations: O1 used, O2 nothing superseded remains, O3 exists once, O4 nothing test-only in production,
O5 paid for by a stated need, O6 the diff holds only the change. "ok" means I found the user/need named.

### Go: config

| Unit | Users / need | Verdict |
|---|---|---|
| `upnpService`, `upnpSTUN`, `upnpRule` (`config/upnp.go`) | `declaration.UPnP`, validation, canonical form | O1 ok (every field validated or rendered). O3: mirrored by `render.upnpService`; render keeps its own subset types for every object, house pattern. |
| `ipv4Uplink`, `anyUplink` | `validateUPnP` only | O1 ok. O3 **candidate 6**. |
| `validateUPnP` | `decodeDeclaration` | O1 ok. O5: each check maps to a bullet of the PR body; the 100-error cap (`bad`) copies the sibling validators; `segmentByID` closure is local (config has no such helper; render has one). Schema gives no `uniqueItems`/format, so the Go checks are not duplicates of schema checks. |
| `publicIPv4` | `validateUPnP` ×2 | O3 **candidate 3**. |
| `canonicalizeUPnP` | `normalizeDeclaration` | ok. Lower-casing the STUN host in both validate and canonicalize is needed (validate runs first on the raw value). |
| `changes.go` edits (singleton list, `objects`, write/delete, `resolveReferences`, `owner`) | singleton plumbing, same shape as `dns` | ok; each is the per-singleton branch the file already has. |
| `sqlite.go` `upnpDDL`, `changeTables`, `changeTable` | versioning | ok, pattern of `ipsecDDL`. O5: a table of its own for one singleton follows the "additive DDL per slice" convention. |
| `schema.go` edits | schema lookup, pointer allow-list | **candidate 14**. |
| `schema.json` `upnpService` + 5 references | validation | ok; no unused `$defs`. |
| `model.go` `UPnP` field | — | ok. |

### Go: render

| Unit | Users / need | Verdict |
|---|---|---|
| `UPnPConf` | `upnp()`, test | O3 **candidate 11**. |
| `upnpMark`, `upnpHTTPPort` | `upnpFilter`, `upnp()` | ok. |
| `upnpService` (render) | decode | ok, all fields read. |
| `upnpInterfaces` | `upnpFilter`, `upnp()` | ok. Called twice per render; cheap. |
| `upnpFilter(policies)` | `nft.go:225`; all three results used; `policies` varies with IPsec policy connections | ok. |
| `upnp()` | `render.go` | O1: description comment lines **candidate 1**; deny lines < 1024 **candidate 2**. `system_uptime`, `uuid`, bitrates: stated or miniupnpd needs. Sources list names `/aliases`, `/segments`, `/rules`: each is an input of `upnpTaken` or the interfaces, ok. |
| `upnpTaken` | `upnp()` | O5 candidate 2. O3: its own port-alias expansion (`portsOf`, depth guard 8) next to `filter.resolveService`; I did not find one existing function that returns spans, see "Not checked". OpenVPN denial not in PR text, candidate 13a. |
| `upnpPublicAddress` | `upnp()` | ok (round-2 finding 2). |
| `publicIPv4` (render) | `upnpPublicAddress` | candidate 3. |
| `nft.go` edits (`MANAGEMENT_REQUIRED`, input, mark, forward, `/upnp` source) | — | ok, each used. |
| `host.RealizerFacts.MiniupnpdTool` + `TOOL_MISSING` | `render/upnp.go:103` | O5: cannot be false on the Andaru image, but every daemon has this fact and finding; pattern. O4 ok. |

### Go: generation, cmd, engine, audit

| Unit | Users / need | Verdict |
|---|---|---|
| `upnpConf`, `upnpUnit`, `upnpChain` | realizer, status | candidate 11. |
| `Realizer.upnp` | `settle` | ok; `placedDigest(prev) == ""` candidate 15c. |
| `Realizer.bootUPnP` | `Boot` | ok. Uses `start --no-block` while `upnp()` documents "restart, never start"; at boot nothing is queued, so not a duplicate decision. Untested (PR says so). |
| `UPnPStatus`, `UPnPMapping` | verb, engine, web | ok; counters and description are the stated "by whom". |
| `ReadUPnPStatus`, `ClearUPnP` (`run` parameter) | verbs pass `runBounded` | ok: `run` is the package's existing way to reach commands, not a test-only seam. `ClearUPnP`'s `is-active`: candidate 4. |
| `ParseUPnPMappings` | internal + test | candidate 12; `l4proto` branch candidate 5. |
| `upnpDescriptions`, `unescapeUserdata` | parser | ok (needed for UTF-8 and control bytes; review findings 6, 9). |
| `store.go` `allowed` | placing the file | ok. |
| `cmd/andaru/upnpstatus.go` (`upnpStatusFilename`, `upnpStatusVerb`, `writeUPnPStatus`, `upnpClearVerb`) | `realize.go` | ok; reuses `writeStatusFile`. Verb argument candidate 9. |
| `realize.go`, `ctl.go`, `help.go`, man pages | verbs and singleton | ok; four singleton lists (config, ctl, help, man) are the existing layout, not new duplication. |
| `engine/upnp_api.go` | `api.go`, `socket_linux.go` | candidates 4, 10. 405 branches are reachable (root bypasses the route table in `authorizeRequest`). |
| `engine/security.go`, `config_api.go`, `api.go` | routes | ok. |
| `audit` (`LayoutVersion` 4, action, rule, `validTarget`, CHECK list, `store_linux.go` generalised migrate condition) | clear is audited | O5: a table rebuild for one action is the cost of the CHECK-constraint design, as v3. `version >= 1 && version < LayoutVersion` replaces `== 1 || == 2` and needs no edit next time: ok. Stale names, candidate 13e. |

### Packaging, image, CI

| Unit | Verdict |
|---|---|
| `packaging/systemd/andaru-upnp.service` | Installed by the existing glob `COPY packaging/systemd/andaru-*.service` (`Containerfile:57`): used. Each directive maps to a stated need (condition, table, forking pid, stop cleanup, retry). |
| `packaging/miniupnpd/upnp.nft` | Used by unit, CI and the namespace test. Candidate 15a/b. Unhooked `chain forward`: miniupnpd is told `upnp_forward_chain=forward`; whether it must exist rests on memory. |
| `tmpfiles.d` `/run/andaru-upnp` | ok. |
| `Containerfile` install, `COPY`, `systemctl disable miniupnpd.service`; preset `disable miniupnpd.service` | The disable is stated twice (build-time and preset), exactly as for `strongswan.service`; pattern, not reported as a candidate. |
| `ci.yml`, `root-tests.sh` (`ANDARU_TEST_UPNP_NFT`) | ok: one env variable, one reader, with a source-tree fallback. |

### Web

| Unit | Verdict |
|---|---|
| `Shell.tsx` title, nav group `Services`, route | ok. A one-item group; the spec asks for "Services → UPnP & NAT-PMP". |
| `api.ts` `upnp`, `saveUpnp`, `upnpStatus`, `clearUpnpMappings` | all called by the screen. No delete method although the API has `DELETE`: nothing unused. |
| `types.ts` `UpnpRule`, `UpnpService`, `UpnpMapping`, `UpnpStatus` | used. `Snapshot.value.upnp`: candidate 8. |
| `upnpEdit.ts` `isUpnpExternal`, `isUpnpListener` | used; candidate 6. |
| `ipv4Network`, `integer` | candidate 7. |
| `newUpnpRule`, `upnpDraftOf`, `upnpPayload`, `checkUpnp`, `upnpErrors`, draft types | used. `upnpErrors` maps `natpmp`, `downloadKbps`, `uploadKbps`, `stun/port`: only schema errors produce these paths; ok. |
| `UpnpScreen.tsx` state (`readSeq`, `savedOverride`, `mounted`, `errorFocusTick`, focus refs) | Same construction as `DnsScreen.tsx:28-62`, copied rather than shared (O3, low: the house pattern is one screen per file with its own state); every piece is read. `canClear`, `canReadStatus`, `hostnames` used. |

### Docs

| Unit | Verdict |
|---|---|
| `docs/superpowers/specs/2026-11-28-upnp-natpmp-design.md` | Follows the sibling spec; restates most of the PR body and `core-api.md` (three texts for one design). Stale Testing section, candidate 13b. |
| `docs/dev/core-api.md` section | Matches the code as read (includes OpenVPN, unlike the PR body). |

### Superseded by the change

Nothing existed before that did this job (no earlier UPnP code, option or doc). Fedora's `miniupnpd.service` is the
one superseded unit and is disabled. Texts that describe the earlier state and were not updated: candidate 13c-e.

## 3. Outside my lens

- `internal/config/upnp.go:44` vs `internal/render/nat.go:261`: the two uplink predicates now disagree on PPPoE
  with IPv4 `none` (noted in candidate 6; the behavioural side belongs to another lens).
- `internal/generation/ownership.go:207-214`: `Teardown` with no live generation cleans up IPsec, OpenVPN and add-ons
  "if present" but has no UPnP counterpart; the design doc says factory reset stops miniupnpd. Only an unease: I did
  not find a state in which miniupnpd runs while `p.Live == nil`.

## Not checked

- `internal/engine/openapi.json` (+399), `internal/render/testdata/upnp.json`, `upnp.links.json` and most of
  `upnp.golden`: not read for unused components or fixture duplication.
- `web/src/screens/UpnpScreen.test.tsx`: not read (test helpers unexamined).
- Whether an existing render function already expands port aliases to spans (would make `upnpTaken`'s `portsOf` a
  duplicate): `internal/render/nft.go` service-set rendering not read in full.
- miniupnpd's source: candidates 2 and 15 rest on its documentation and on memory, not on a lookup.
- `web/src/dhcpEdit.ts` `servedIpv4` body (candidate 7).
- Nothing was run.
