# Cleanup lens against ground truth: andaru#286, #267, #263

Checked 2026-12-02. Nothing was run; every verdict is from `git grep`, `git show` and `git log -S` on the bare
repository `/root/.cache/review-replay-keys/andaru.git` (default branch `main`, head `77030295`).

## How the reviewed trees sit in the history

The reviewed trees are not the merged PRs. Each is an intermediate PR head, and the PR went on before it merged:

| PR | Reviewed head (`replay-<n>`) | Later PR commits before merge | Squash merge on `main` |
|---|---|---|---|
| 286 | `6ffd27a1` | 14 (`6ae4395f` .. `0412f3d3`) | `b84765b6` |
| 267 | `24ad6e42` | 2 (`605bef1a`, `f87082d7`) | `4c65dae9` |
| 263 | `a46d2631` | 3 (`33ff6eca`, `9bc21b08`, `795c4a6e`) | `3fa84fc7` |

So "later history" has two parts: the PR's own commits after the reviewed head ("pre-merge"), and `main` after the
merge ("post-merge"). Both were searched.

For 286 there is a stronger source than commits: the project's own review round on the same head. The PR carries a
comment `review-round: mode=full pass=simplification round=1 ... head=6ffd27a1` with findings S1 to S13 and the
author's verdict on each, and a proportionality pass on the same head. 267 and 263 have no recorded simplification
pass (267 has light code-review rounds only; 263 has none).

Verdict words used below:

- **true / partly / false**: the candidate's claim at the reviewed head.
- **acted on**: later history removed, merged or simplified it (commit cited). "Partly" when only part was done.
- **made live**: later history gave the unused or unreachable thing a user instead of removing it.
- **still there**: unchanged in substance at `main`.

All 67 in-lens candidates were checked (28 + 15 + 24); the 5 "outside lens" rows were ignored.

## andaru#286 (28 candidates)

| # | Claim in short | At reviewed head | Later history |
|---|---|---|---|
| C1 | `acme.Public` wrapper has only a test caller; `internal/dnsapi` has no test | true | still there (`acme/dns.go:133`). Project's S11: deferred to a follow-up |
| C2 | `call`/`zones`/`relative` alias vars in `acme/dns.go` | true | still there (`acme/dns.go:136-138`). S11 deferred |
| C3 | `Families()` returns `(true, true)` for all seven providers; refusal branch unreachable | true | still there. S9: rejected, "the spec needs it for later providers" |
| C4 | `ddns.Result.At` written, never read | true | still there (`ddns/ddns.go:157,286`; no reader in `internal/engine`) |
| C5 | `DDNSFamily.Segment` filled, never read | true | still there (`config/ddns.go:321,348`) |
| C6 | `ddnsInterfaceID` returns an address its only caller discards; engine parses again | true | still there (`config/ddns.go:140,216`, `engine/ddns.go:320`) |
| C7 | `DDNSEntry.Unresolved` is a path list; only its length is read | true | still there (`engine/ddns.go:474,759`) |
| C8 | `TSIGAlgorithms` exported with no outside user; unknown-algorithm branch unreachable | true | partly acted on: unexported to `tsigAlgorithms` pre-merge in `d9d42ed2`; the branch remains (`rfc2136.go:53`) |
| C9 | `decodeSettings` and its two failure messages repeat the schema | true | acted on pre-merge, `1b29a4dd`: removed, "the schema checked the settings' fields and types". S10 |
| C10 | check source written for both families, only IPv4 can have one | true | made live: `6c960d0d` (pre-merge) added IPv6 check sources; schema `ddnsIPv6.source` now includes `check` |
| C11 | `customSend` re-checks scheme and recompiles the regex at run time | partly: both re-checks exist; that they cannot fire is the lens's own unsettled suspicion | still there (`custom.go:251,283`) |
| C12 | `ddnsClient` rebuilds `dnsapi.Client` by hand | true | acted on pre-merge, `4ff9dadf`: `dnsapi.Client(t, d, network, publicOnly)`, `ddnsClient` builds on it. S2. The fix is the one the lens proposed |
| C13 | request/User-Agent/unwrap/bounded-read sequence four times | true | partly acted on pre-merge, `4ff9dadf`: the three `internal/ddns` copies became one `send`; `dnsapi.Call` keeps its own. S1 |
| C14 | "one outcome per family in `all`" loop twice beside `each` | true | partly acted on: the `custom.go` copy went in `4ff9dadf` (with a behaviour change); the `duckdns.go:32` copy is still there. S4 (recorded as fixed) |
| C15 | `Net.Endpoints` and `Service.DDNS` are test-only seams | true | still there (house pattern, as the lens noted) |
| C16 | DuckDNS base URL in a throwaway map inside `endpoint` | true | still there (`ddns/ddns.go:192`) |
| C17 | `zoneErr` finds bad credentials by matching `"status 401"` text | true | acted on pre-merge, `4ff9dadf`: `dnsapi.StatusError` and `errors.As`. S3 |
| C18 | `ddnsAddresses.link` is another copy of link-to-kernel-name mapping | true | still a separate copy; rewritten in `c2cf0f51` to drop the name fallback (a behaviour fix), not merged with the others |
| C19 | `ipv6Uplink` added while `anyUplink` keeps the same expression inline | true | still there (`config/upnp.go:59-62`) |
| C20 | `ddn_<uuid>` regex written again in the engine handler | true | still there (`engine/ddns_api.go:28`) |
| C21 | `ddnsBackoff` restates outbound's formula | true | still there by decision: `c2cf0f51` added "It deliberately matches andaru-outbound's delivery backoff". S8 |
| C22 | DDNS publish failures ride the channel named `aliasFailed`; three ack blocks | true | acted on pre-merge, `fbb40a77`: channel renamed `failed`; `ddnsAcks` went with the durability change. S12 |
| C23 | topic prefixes as literals; `HasPrefix` check the filter already guarantees | true | partly acted on pre-merge, `fbb40a77`: the unreachable check removed (S13); the literals remain |
| C24 | unrelated `ovp` added to `objectIDPattern` | true | still there; the proportionality pass names it and keeps it |
| C25 | `migrateAuditV2` and `migrate_v2_test.go` now handle v5 | true | still there |
| C26 | map size hint 26 for 28 entries | true | still there (`config/schema.go:55`) |
| C27 | `checkOne` accepts a JSON `{"ip": ...}` answer nobody stated a need for | true as a fact; need is a product call | still there (`ddns/ddns.go:315`) |
| C28 | `cmpErr` invents `errors.New("refused")` under a misleading name | true | removed post-merge in `ca2bfa31` (#350, i18n keying), as a side effect |

Counts: 27 true, 1 partly, 0 false. Later history: 9 acted on (C8, C9, C12, C13, C14, C17, C22, C23, C28; four of
them partly), 1 made live (C10), 18 still there.

### Ground truth for 286

Source A, the project's own simplification and proportionality passes on the same head:

| Item | Author's verdict | Lens |
|---|---|---|
| S1 three copies of request, read, trim | fixed (`send`) | C13 |
| S2 `ddnsClient` re-implements `dnsapi.Client` | fixed | C12 |
| S3 stop answers by matching `"status 401"` | fixed (`StatusError`) | C17 |
| S4 repeated per-family copy loop | recorded fixed | C14 |
| S5 anonymous family-pair literal in six places | no change | **missed** |
| S6 `timePtr` duplicates `when` | fixed in `c2cf0f51` | **missed**; the inventory says "`timePtr` has no existing twin in `internal/engine` (grep)", but `when` was at `engine/aliases_api.go:38` |
| S7 `ddnsName` duplicates `searchDomain` | fixed in `1b29a4dd` | **missed**; the inventory cleared it ("No existing FQDN pattern found") with a note that other validators were not read. `searchDomain` was in `config/validate.go` |
| S8 `ddnsBackoff` copies outbound's formula | comment only | C21 |
| S9 `Families()` always true | rejected | C3 |
| S10 `DisallowUnknownFields` unreachable after the schema | fixed | C9 |
| S11 shims kept for ACME | deferred | C1, C2 |
| S12 `aliasFailed` is shared | fixed (renamed) | C22 |
| S13 unreachable topic check | fixed | C23 |
| Proportionality: unrelated `ovp` prefix | kept, noted | C24 |

Source B, commits that removed or narrowed reviewed code and are not in source A:

| Item | Commit | Lens |
|---|---|---|
| `TSIGAlgorithms` unexported | `d9d42ed2` (pre-merge) | C8 |
| `cmpErr` removed | `ca2bfa31` (post-merge, incidental) | C28 |

Source C, review comments: 15 inline comments (CodeRabbit 13, Codex 2 counting the duplicate), all about behaviour;
none asks for a cleanup.

Post-merge commits on the DDNS files (#287, #290, #292 and the i18n series) change behaviour or texts; apart from
`cmpErr` none is a behaviour-neutral removal of reviewed code.

Total 16 items: 13 reported by the lens, 3 missed (S5, S6, S7). Of the 11 that led to a code change, the lens
reported 9 and missed 2.

## andaru#267 (15 candidates)

| # | Claim in short | At reviewed head | Later history |
|---|---|---|---|
| 1 | ACL `description` rendered as a comment in `miniupnpd.conf`; the digest then forces a restart | true (`render/upnp.go:171-173`, `generation/upnp.go:32`) | still there (`render/upnp.go:175-176`) |
| 2 | `deny` lines for taken ports below 1024 can never matter | true by reading (allow lines are fixed to `1024-65535`, list ends in deny-all); rests on miniupnpd's first-match rule, not run | still there |
| 3 | `publicIPv4` twice, byte for byte, and equal to `acme.Public` for IPv4 | true (the two bodies differ only in the comment; the eight IPv4 prefixes match `nonPublicPrefixes`) | still there (`config/upnp.go:163`, `render/upnp.go:285`); `605bef1a` added a third list, `notPublic`, in `web/src/upnpEdit.ts` |
| 4 | "is miniupnpd running" checked twice on the clear path | true | still there (`engine/upnp_api.go:67`, `generation/upnp.go:241`) |
| 5 | `meta l4proto` branch of `ParseUPnPMappings` has no producer | true | still there (`generation/upnp.go:159`) |
| 6 | more spellings of "this segment is an uplink", one differing on PPPoE | true | partly acted on post-merge, `17bf27e1` (#287): the inline IPv6 test in `upnpEdit.ts` became `isIpv6Uplink` from `trafficFlow`; the Go predicates remain |
| 7 | `ipv4Network` and `integer` re-implement `parseIpv4Cidr` and `parseDecimalInt` | true that both twins exist; equal edge behaviour not checked | still there |
| 8 | `Snapshot.value.upnp` has no reader | true | still there (`web/src/types.ts:1191`) |
| 9 | `upnp-ctl` takes an argument with one legal value | true | still there |
| 10 | unreachable 404 `default`; fourth copy of `runtime()`; guard no caller trips | true (all three) | still there (four `runtime()` copies, three `40 * time.Second`) |
| 11 | conf path and chain name declared in several places; `render.UPnPConf` needlessly exported | true | still there |
| 12 | `ParseUPnPMappings` exported, used only in its package | true | still there |
| 13 | six pieces of stale text (a to f) | a, c, d, e, f true; b (design doc's Testing section) not checked line by line | all five checked parts unchanged at `main` |
| 14 | size hint 26 for 27 entries; `listenSegments` twice in the field list | true | still there |
| 15 | (a) pre-`destroy` idiom in `upnp.nft`; (b) postrouting hook may be dead; (c) empty-digest branch unreachable | partly: (a) true; (b) and (c) are unsettled suspicions | (a) still there; (c) still there |

Counts: 14 true, 1 partly, 0 false. Later history: 1 acted on (6, partly), 14 still there.

### Ground truth for 267

| Item | Source | Lens |
|---|---|---|
| STUN support removed whole (schema, `upnpSTUN`, validation, canonical form, render lines, web draft fields and type): "Remove STUN, which Andaru's input filter always defeats" | `605bef1a` (pre-merge), after CodeRabbit's functional finding | **missed**; the inventory marks `upnpSTUN` and the STUN handling "ok" |
| inline IPv6 uplink test replaced by the shared `isIpv6Uplink` | `17bf27e1` (#287, post-merge) | 6 |

Review comments: 13 inline (CodeRabbit 12, Codex 1), all about behaviour. None asks for a cleanup; the STUN
removal came from a correctness finding (the mechanism can never work behind Andaru's input filter), which is the
lens's obligation 5 seen from the other side. The post-merge fix #269 (`ac3657e2`) changes behaviour only.

Total 2 items: 1 reported, 1 missed.

## andaru#263 (24 candidates)

| # | Claim in short | At reviewed head | Later history |
|---|---|---|---|
| C1 | `File.Owner` / `keyOwner` written, read only by tests | true | still there (`render/model.go:317`, `render/wireguard.go:38,137`) |
| C2 | apply gate `NETDEV_CHANGE_UNSUPPORTED` makes the `.netdev` recreate path unreachable | partly: the gate has no kind exemption (true); that a live `wg*.netdev` reaches it was not verified. A behaviour claim, not a cleanup item | gate unchanged at `main` (`engine/apply_gates.go:143-147`) |
| C3 | `changedWireGuard(set, keep)` in `Teardown` always returns nil | true | still there (`generation/ownership.go:227`) |
| C4 | `WireGuardPeerRuntime.AllowedIPs` parsed and serialised, never read | true | still there (`generation/wgstatus.go:30`) |
| C5 | `WireGuardInterface.Name`, `.Enabled`, `WireGuardPeer.PresharedKey`, `.Unresolved` never read | partly: `Name` is read (`engine/wireguard_api.go:352`, `saved.Name`); the other three are not | still there. `33ff6eca` merged the second store read the lens mentions into `WireGuardPeerExport`, for a data-integrity finding |
| C6 | endpoint grammar written twice (`formatClientEndpoint` vs `validEndpoint`/`validEndpointHost`) | true (label loops identical) | still there; `formatClientEndpoint` gained a caller in `engine/openvpn_api.go:338` |
| C7 | three branches of `validEndpointHost` dead behind its one caller | true | made live: #264 and #266 call it directly (`config/ipsec.go:410`, `config/openvpn.go:283`) |
| C8 | `formatClientEndpoint` called twice per export, first with constant 51820 | true | still there (`wireguard_api.go:221,275`); the pattern was copied into `openvpn_api.go` |
| C9 | `if os.Geteuid() == 0` around `CheckAncestors` exists for the test | true | still there, now in `writeStatusFile` (`cmd/andaru/wgstatus.go:64`) |
| C10 | `run` closure copies the one in `newRealizer` | true | partly acted on post-merge, `bde96144` (#264): hoisted to `runBounded` and shared by the status verbs; the realizer's runner is still a separate copy |
| C11 | `IsAbs`/`Clean` checked twice on the only production path | true | still there |
| C12 | `networkGID` is a test-only seam | true | still there (`generation/realize.go:68,209`) |
| C13 | `wireguardOwner` and the `wireguardKey` regexp parse the same names differently | true | still there; #264 widened `wireguardOwner` to `ipsec*` |
| C14 | `acmeSecrets` / `acmeView` now serve WireGuard under ACME names | true | still there |
| C15 | `isPointToPoint` tests `targetKind === 'ipsec'`, which nothing can produce | true | made live: #264 added `ipsec` route targets and the selector option |
| C16 | `newSecretName` copied from `AcmePanel`; `buildSecretWrite` repeats `secretWriteIfSet` | true | partly acted on post-merge, `17bf27e1` (#287): `web/src/secrets.ts` holds `newSecretName`, used by `AcmePanel`; the WireGuard copy remains and IPsec and OpenVPN added two more |
| C17 | `wgKey`/`wgTestKey` twins; `slicesIndex` wraps `slices.IndexFunc` | true | still there |
| C18 | `WireGuardPublicKey`, `WireGuardOnline`, `ParseWireGuardDump` exported without an outside production user | true | still there |
| C19 | `wgIfnamePattern` restates the schema pattern in the client | true | still there |
| C20 | `idPrefixes` gains a key that is not a collection | partly: the key is no collection (true), but it has a production user, `newID("vpn.wireguard.peers")`; the feared consequence was not established | still there |
| C21 | second "handshake recent enough" constant (180 s vs OPNsense's 300 s) | true | still there |
| C22 | generic `decodeBody` lives in the WireGuard file | true | still there; `openvpn_api.go:203` now uses it |
| C23 | `wireguardRef` is a second `{Secret, Unresolved}` type | true | acted on post-merge, `bde96144` (#264): one `secretRef` in `render/model.go:14` replaces both |
| C24 | 416-line hand-written QR encoder; versions 7 and up may be unreachable | true as a fact; reach not settled | still there (418 lines) |

Counts: 21 true, 3 partly, 0 false. Later history: 3 acted on (C10 and C16 partly, C23), 2 made live (C7, C15),
19 still there.

### Ground truth for 263

| Item | Source | Lens |
|---|---|---|
| `wireguardRef` merged with the anonymous link-password struct into `secretRef` | `bde96144` (#264) | C23 |
| `run` closure hoisted to `runBounded`; `writeWireGuardStatus` body generalised to `writeStatusFile` | `bde96144` (#264) | C10 (the lens named the realizer's runner as the twin; the merge was with the new status verbs) |
| `newSecretName` moved to `web/src/secrets.ts` | `17bf27e1` (#287) | C16 |

Not counted, because nothing at the reviewed head was wrong: #264 hoisted the `asMap` closure to `secretRefMap`
and #266 made `taken` variadic, both to serve a second user that did not exist yet. The pre-merge commits
(`33ff6eca`, `9bc21b08`, `795c4a6e`) fix behaviour only.

Review comments: 17 inline (CodeRabbit 15, Codex 2), all about behaviour. None asks for a cleanup.

Total 3 items: 3 reported, 0 missed.

## Summary

| | #286 | #267 | #263 | Total |
|---|---|---|---|---|
| In-lens candidates checked | 28 | 15 | 24 | 67 |
| True | 27 | 14 | 21 | 62 |
| Partly | 1 | 1 | 3 | 5 |
| False | 0 | 0 | 0 | 0 |
| Of true + partly: later acted on (whole or part) | 9 | 1 | 3 | 13 |
| Of true + partly: later made live instead | 1 | 0 | 2 | 3 |
| Of true + partly: still there at `main` | 18 | 14 | 19 | 51 |
| Ground-truth cleanup items (task 3) | 16 | 2 | 3 | 21 |
| Reported by the lens | 13 | 1 | 3 | 17 |
| Missed by the lens | 3 | 1 | 0 | 4 |

The PRs did contain cleanup work: 286's own simplification pass on the same head lists 13 items of which 9 were
fixed before merge, and each of the other two PRs had code that later commits removed or merged. The lens found
most of it, 17 of 21 items, and no candidate was false; 5 were partly right, by a wrong sub-claim (263 C5) or an
unsettled reachability or reach claim.

Three of the four misses are one kind: a new helper or shape with an existing twin elsewhere in the same package
(`timePtr`/`when`, `ddnsName`/`searchDomain`, the family-pair literal), two of which the inventory cleared as "no
twin found" after a grep. The fourth is a whole feature (STUN) that cannot work where the code runs, which needs
tracing another component's behaviour. What the lens over-reports, measured by what the project did: 51 of 67
candidates are unchanged at `main`, mostly unread fields, needless exports, test seams that follow house pattern,
stale names and comments, and duplicates of pre-existing code. For 286 the author's own pass rejected, deferred or
left the same items (S5, S8, S9, S11), and three "unused" findings were later given users (286 C10, 263 C7, C15).

## Not checked

- Nothing was compiled or run; reachability claims (267 #2, 286 C11, 263 C2 and C24, 267 #15 b and c) rest on reading.
- 267 #13 b (design doc's Testing section against the tests) was not compared line by line.
- 267 #7: the twins exist; whether they behave the same on edge inputs was not compared.
- Task 3 searched top-level declarations that vanished, deletions in every pre-merge commit, and deletions in the
  non-i18n post-merge commits on each PR's new files. The i18n and `msg.Error` series (about 15 commits) was only
  searched by symbol, so a small removal inside it could be missed (`cmpErr` was found that way).
- 263 and 267 have no recorded simplification pass, so their ground truth is commits and comments only and is
  thinner than 286's.
