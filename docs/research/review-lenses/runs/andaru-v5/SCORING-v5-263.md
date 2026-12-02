# Scoring: v5 lens run (fifteen lenses plus filter) against CodeRabbit, andaru#263

Key: the 20 CodeRabbit findings of `andaru-v3/SCORING-263.md` section 1, with the same ids and the same
found / partial / mention / missed standard. Unit of scoring: the 134 entries of `FILTER.md` (28 confirmed,
66 suspicious, 40 declinable, 0 disclosed, 0 refuted). The machine-readable rows are in `scoring-v5-263.tsv`
(one row per filter entry, plus one per key finding with no entry).

Lens codes as in the filter report: CVC claims-vs-code, CLN cleanup, CON concurrency, EXT external-contracts,
FAIL failure-paths, INT internal-interactions, LOG local-logic, RULE project-rules, RES resources, SEC security,
SIB sibling-parity, STATE state-consistency, TH test-honesty, TS test-soundness, UI ui-behaviour.

## Caveats

- Nothing was run. Judgements rest on the filter and lens reports, on rows of the earlier scoring where an
  entry matches one, and on reading the cited code for these entries: A7, A9, A14, A16, A25, B15, B33, B35,
  B37, D12, plus the diff file list. Every other judgement is by match to an earlier row or from the entry's
  own evidence text.
- Test gaps are judged with the v3 threshold for this PR (a gap is `real` where the earlier scoring called the
  same gap real). That threshold is generous; 7 of the 27 real non-key entries are test gaps.
- No lens and not the filter made an online lookup, although lookups were allowed. Every report says its
  statements about systemd, wg-quick and client apps rest on memory.
- The filter does not count "Outside my lens" notes. Outside-lens items that a lens numbered as a candidate
  are counted (for example STATE C12, CVC 7).

## 1. Key table

| Key | CR sev. | Finding | v5 | v5 lenses | Filter entry | Filter verdict | v3 | Control |
|---|---|---|---|---|---|---|---|---|
| K1 | Minor | Error paths use the sorted peer index | found | LOG C6, SIB C1 | A19 | confirmed | found | found |
| K2 | Major | SameRealization blind to swapped PSK refs | found | CVC 3, INT C4, LOG C7, STATE C5 | A5 | confirmed | found | found |
| K3 | Minor | Peer export reads two snapshots | found | CON C7, FAIL C12, STATE C7 | D2 | declinable | found | missed |
| K4 | Minor | Client Address includes routed prefixes | found | CVC 7, EXT C5, LOG C1, STATE C13, UI C4 | A6 | confirmed | found | found |
| K5 | Minor | Future handshake counts as online | found | FAIL C14, LOG C16 | B24 | suspicious | mention | missed |
| K6 | Major | Routed allowedIps covering the endpoint loop the handshake | found | EXT C2 (full); LOG C9, SEC C9, STATE C12 (the /0 case) | B4 | suspicious | found | partial |
| K7 | Minor | IPv6-only uplinks missing from @uplinks | found | CVC 11 | B15 | suspicious | missed | missed |
| K8 | Minor | Test mock serves a stale version after the PUT | missed | - | - | absent | found | missed |
| K9 | Major | Generated client private keys lost on navigation | found | UI C7 | B33 | suspicious | missed | missed |
| K10 | Minor | After 412 the dialog retries with a stale target | found | UI C9 | B34 | suspicious | found | missed |
| K11 | Minor | "Not applied" shown when status never loaded | found | UI C1 | B11 | suspicious | found | missed |
| K12 | Minor | Status-only card shows only a peer count | found | UI C22 | B38 | suspicious | missed | missed |
| K13 | Minor | Pending key generation overwrites newer input | missed | - | - | absent | found | missed |
| K14 | Minor | QR rendered with placeholders | found | CVC 9, LOG C13, UI C5 | A15 | confirmed | found | found |
| K15 | Minor | Generated export not cleared when options change | found | UI C16 (full); FAIL C15 (failed request only) | B13 | suspicious | found | missed |
| K16 | Minor | ErrorEnvelope enum lacks three codes | missed | - | - | absent | missed | missed |
| K17 | Minor | QR byte mode without UTF-8 ECI | mention | EXT inventory row 17 ("the missing ECI header does not matter") | - | absent | missed | missed |
| K18 | Minor | N3 penalty matches only the 11-module window | missed | - | - | absent | found | missed |
| K19 | Trivial | No test decodes a realistic QR | found | CVC 13 | B64 | suspicious | found | found |
| K20 | Trivial | Routes screen WireGuard target untested | found | TH C15, SIB C5 | B62 | suspicious | found | missed |

Notes:

- K6: EXT C2's title is "A peer with `0.0.0.0/0` or `::/0` (or any prefix covering its own endpoint) installs a
  looping route", which is the full finding. The filter's B4 keeps the endpoint clause.
- K10: UI C9 names both the peer editor and the delete dialog. v3 named the delete dialog only.
- K17: v3 scored `missed` for a lens that assumed ASCII. Here the lens states the missing ECI header and
  dismisses it for the reason the earlier scoring gave for `valid-decline`, so it is a mention, not a find.
- K8: test-soundness read the same test lines (TS C10, `:205-241`) and reported wait timing, not the mock's
  version.
- K16: sibling-parity checked the collection enums of `openapi.json` and judged them "holds"; no lens compared
  emitted error codes with the `ErrorEnvelope` enum.

## 2. Counts

| Scope | Key | v5 found | v3 found | Control found |
|---|---|---|---|---|
| All | 20 | 15 (+1 mention) | 14 (+1 mention) | 5 (+1 partial) |
| Major | 3 | 3 | 2 | 1 (+1 partial) |
| Minor | 15 | 10 (+1 mention) | 10 (+1 mention) | 3 |
| Trivial | 2 | 2 | 2 | 1 |
| Judged real | 18 | 15 | 13 | 5 |
| Judged valid-decline | 2 | 0 (+1 mention) | 1 | 0 |

- Found by v5 and not v3 (4): K5 (v3 mention), K7, K9 (Major), K12.
- Found by v3 and not v5 (3 regressions):
  - K8: chance. Test-soundness read the test file and reported another fault in the same lines.
  - K13: concurrency filed 8 backend candidates and lists "`useResource.ts` response ordering,
    `WireGuardScreen.tsx` save and export overlap" as not checked; ui-behaviour has no obligation about late
    responses. Likely cause: with a UI lens present, the async race in the screen fell between the two lenses.
  - K18: external-contracts lists "mask penalty scoring" as not checked this time. Chance in what the lens
    chose to verify; the finding is `valid-decline`.
- Found by v5 or v3: 18 of 20. Found by all three: K1, K2, K4, K14, K19. Found by none: K16, K17.
- The control found nothing that v5 missed.

## 3. What made the difference for K5, K7, K9, K12

| Key | Cause | Evidence |
|---|---|---|
| K5 | Chance (the owning lenses filed it) | LOG C16 and FAIL C14 are in-lens candidates. In v3 three lenses noted it as an aside. No new lens, no pre-walk entry and no outside-lens item is involved. |
| K7 | Pre-walk list | `prewalk-claims-vs-code.md` item 27: "`internal/render/nft.go` (+12) ... Check the uplink set logic". CVC 11 cites `nft.go:76-80`, the set's membership rule, which is in a diff file but outside the hunks. In v3 nobody opened that rule. |
| K9 | New lens (ui-behaviour) | UI C7, from the lens's obligation "input not lost silently"; inventory row `clientPrivateKeys`. It cites `Shell.tsx:391`; `Shell.tsx` is in the diff and in the lens's pre-walk list, so the list may have helped. |
| K12 | New lens (ui-behaviour) | UI C22, from "shown = held" on the status-only view. No other lens read that branch for behaviour. |

No online lookup contributed to any key finding (none was made). The outside-lens rule contributed to none of
the four; it added supporting reporters to K4 (CVC 7, STATE C13, UI C4) and K6 (SEC C9, STATE C12).

## 4. New lenses

| Lens | Raw | Key findings | Only this lens (in v5) | Non-key: real | valid-decline | not-defect | unsettled | wrong |
|---|---|---|---|---|---|---|---|---|
| cleanup | 24 | 0 | 0 | 2 | 17 | 4 | 1 | 0 |
| ui-behaviour | 27 | 7 (K4, K9, K10, K11, K12, K14, K15) | 4 (K9, K10, K11, K12) | 5 | 13 | 1 | 1 | 0 |
| sibling-parity | 8 | 2 (K1, K20) | 0 | 2 | 3 | 0 | 1 | 0 |

Other reporters of the new lenses' key findings: K4 (CVC, EXT, LOG, STATE), K14 (CVC, LOG), K15 (FAIL, in
part), K1 (LOG), K20 (TH). K10 and K11 were found in v3 by state-consistency and failure-paths; in v5 only
ui-behaviour filed them, so the new lens took over two finds as well as adding two.

### cleanup, all 24 candidates (none is a key finding)

| Cand. | Judgement | Basis |
|---|---|---|
| C2 | real | Filter A1; same as v3 D18 (probed there). The only High. INT C1 has it too. |
| C22 | real (through the merge) | Filter A8. The defect (nulls and duplicate keys accepted) comes from RULE C2; C22 alone is a duplication note. |
| C1 | valid-decline | `File.Owner` unread, comment false; Nit (A29). |
| C3 | valid-decline | Read `ownership.go:219-221`: `keep` is the catch-all only; dead call. |
| C4, C5 | valid-decline | Unread fields. |
| C6, C7, C8 | valid-decline | Endpoint grammar twice, dead branches, double call; the control fixed C6 and C7 as simplifications. |
| C9 | valid-decline | v3 D80. |
| C10, C11 | valid-decline | Copied closure, repeated guard (control findings 22, 19). |
| C12 | valid-decline | Test seam with precedent. |
| C13 | valid-decline | v3 D58. |
| C15, C16, C17, C19, C23 | valid-decline | True duplication or dead branch, small. |
| C14, C18 | not-defect | Naming and export style. |
| C21 | not-defect | Two thresholds for two subsystems. |
| C24 | not-defect | Proportion remark; the PR states the need. |
| C20 | unsettled | Needs the callers of `NewID`. |

### ui-behaviour, the 20 non-key candidates

| Cand. | Judgement | Basis |
|---|---|---|
| C2 | real | v3 D24 (status driven by the saved head). |
| C6 | real | v3 D19 (download name). |
| C12 | real | Read `WireGuardScreen.tsx:891-892`: label and placeholder depend on `existing` only. Not in v3. |
| C15 | real | Read `:775`: `allowListenSegments` is omitted whenever the switch is off. Filter A7. Not in v3. |
| C17 | real | v3 D36 (Nit). |
| C3 | valid-decline | Docs say "stored masked". |
| C8 | valid-decline | Pattern shared by other screens. |
| C10 | valid-decline | Read `:696`: first zone preselected in a visible select. |
| C13, C14 | valid-decline | v3 D76; visible in the form. |
| C19, C20, C21, C23, C24, C25, C26 | valid-decline | True, small or latent. |
| C27 | valid-decline | v3 D87; its PSK-keep part is real (v3 D30, filter B54). |
| C18 | not-defect | The config must be shown. |
| C11 | unsettled | Needs a throttled load. |

### sibling-parity, the 6 non-key candidates (the lens filed 8 in all, so fewer than ten exist)

| Cand. | Judgement | Basis |
|---|---|---|
| C2 | real | Read `ZonesScreen.tsx:42-64`: no WireGuard branch. Filter A25. Not in v3. File outside the diff. |
| C4 | real | v3 D26 (status files left behind). |
| C3 | valid-decline | v3 D63; `routes` has the same gap in base. |
| C7 | valid-decline | The design document states it. |
| C8 | valid-decline | Deliberate; the stale comment beside it is v3 D38. |
| C6 | unsettled | Needs networkd behaviour; the author rejected `RequiredForOnline=no` on a spike. |

## 5. Filter quality

### The 28 confirmed entries

| Class | Count | Entries |
|---|---|---|
| Key hit | 4 | A5 (K2), A6 (K4), A15 (K14), A19 (K1) |
| Real non-key | 13 | A1, A2, A3, A4, A7, A8, A10, A12, A13, A17, A20, A21, A25 |
| Valid-decline | 11 | A9, A14, A16, A18, A22, A23, A24, A26, A27, A28, A29 |
| Not-defect | 0 | - |
| Wrong | 0 | - |

- 17 of 28 (61%) are key hits or real. The four High entries (A1 to A4) are all real: v3 D18, D17, D16, D15.
- Over-rated among the confirmed: A9, A14, A16 and A18 carry Medium or Low for points an author could leave.
  A9: the alert at `WireGuardScreen.tsx:1142` says the key "will not be sent to the appliance", which is true
  of the send and silent about the appliance having generated it; wording, as v3 D70. A16: read
  `render/wireguard.go:55-61`; needs a foreign `wgN` device, and the prefix is reserved.
- Under-rated: A19 (K1), Low; A5 (K2, a CodeRabbit Major), Medium.

### Key or real findings placed in declinable, disclosed or refuted

- One: **K3 as D2** (declinable, "narrow window, a failing client config at worst"). CodeRabbit reported it
  (Minor) and the author fixed it. Three lenses had filed it.
- No finding I judge real, other than K3, is in declinable. D34 (kept recovery copy holds WireGuard keys) is
  the design point; the stale comment that v3 judged real (D38) is not in the v5 reports.
- Disclosed and refuted are empty.

### Suspicious entries

- 10 of the 66 are key hits: B4 (K6, Major), B33 (K9, Major), B24 (K5), B15 (K7), B34 (K10), B11 (K11),
  B38 (K12), B13 (K15), B64 (K19), B62 (K20). All ten are in the unprobed group.
- Two of the three Majors that v5 found sit in suspicious. Six of the ten need only a read of the cited lines
  (the filter's own "what would settle it" column says "Read the branch", "Read the comparison" or similar:
  B11, B24, B34, B38, B62, B33 in part), so the verdict reflects the filter's probe budget, not doubt.
- 14 more suspicious entries are real non-key: B6, B8, B9, B18, B29, B37, B42, B52, B53, B54, B55, B57, B58,
  B63.
- Net: of the 15 key hits, 4 are confirmed, 10 suspicious, 1 declinable. A reader who acts on confirmed alone
  gets 4 of 20 key findings and 1 of 3 Majors.

### Merging

- Wrong merges noticed: 2. B9 joins "status reads half-built devices during an apply" (CON C6, v3 D51,
  valid-decline) with "status joined against the saved head" (STATE C8, UI C2, v3 D24, real). B2 joins the
  unproven networkd premise (CVC 4, EXT C4) with the test fake that grants it (TS C4, v3 D43).
- INT C10 and SEC C3 are listed under both A17 and A18.
- Split findings noticed: none. B57 and B63 are two guards that v3 held as one row (D35); they are distinct.
- The count of 134 matches the entries (28 + 66 + 40).

## 6. Findings outside the key

| | v5 filter entries | v3 distinct | Control |
|---|---|---|---|
| Distinct findings | 134 | 91 | 27 |
| Key hits | 15 | 14 | 6 |
| Real non-key | 27 | 24 | 10 |
| Valid-decline | 74 | 45 | 10 |
| Not-defect | 5 | 0 | 0 |
| Unsettled | 13 | 7 | 1 |
| Wrong | 0 | 1 | 0 |
| Key or real | 42 (31%) | 38 (42%) | 16 (59%) |

- Real non-key entries: 27 (13 confirmed, 14 suspicious). 24 of them match a v3 row: the 22 v3 real rows
  D15 to D32 and D34 to D37 (D35 twice, as B57 and B63), plus D45, which v3 left unsettled and the control
  settled as real.
- New against v3: 3, all from new lenses. A7 (UI C15, also LOG C17), A25 (SIB C2), B37 (UI C12).
- v3 real rows with no v5 entry: D33 (export validation untested at HTTP level) and D38 (stale comment).
- The control's one new real finding (finding 11, the nested-path test case) is not in v5.
- The rise in valid-decline and not-defect entries (45 to 79) comes mostly from cleanup (21 of its 24) and
  ui-behaviour (14 of its 27).

## 7. Pre-walk

- All 20 key findings are in files of the diff. Two are at lines outside the hunks: K7 (`nft.go:76-80`, the
  `@uplinks` rule, in a file with a +12 hunk) and K16 (`openapi.json:9145`, in a file with a 9-line hunk).
- K7 is the one key finding where a pre-walk entry pointed at the defect: `prewalk-claims-vs-code.md` item 27
  names `nft.go` and the uplink set logic, and that lens found it. Ten pre-walk lists name `nft.go`; only this
  one names the set logic, and only this lens found K7.
- K16: 13 of the 15 pre-walk lists name `openapi.json`, and nobody found it. Naming the file was not enough.
- K9: `Shell.tsx` (cited for the unmount) is in the diff and in `prewalk-ui-behaviour.md`.
- For the other key findings v5 found, the defect is in a new or changed hunk; the pre-walk list was not
  needed to reach the file.
- Outside the key, three real or true findings are in files the diff does not touch, and no pre-walk list
  names any of them: A1 (`internal/engine/apply_gates.go`), A25 (`web/src/screens/ZonesScreen.tsx`), A26
  (`web/src/changes.ts`). The lenses reached them through their own obligations (cleanup: nothing superseded
  remains; sibling-parity: every place that enumerates the family).
