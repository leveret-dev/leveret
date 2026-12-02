# Scoring: andaru#267, v5 lens run (fifteen lenses plus filter) against CodeRabbit

Key, key ids and the found / partial / mention / missed standard are those of `andaru-v3/SCORING-267.md`.
The unit of scoring is the filter entry in `out5/andaru-267/FILTER.md` (104 entries: 54 confirmed, 21 suspicious,
24 declinable, 5 disclosed, 0 refuted, from 192 raw candidates). Machine-readable rows: `scoring-v5-267.tsv`
(one row per filter entry, one per key finding v5 missed).

Nothing was executed for this scoring. I read the fifteen lens reports, the filter report, the pre-walk lists and,
for the judgements marked "read" below, the code on branch `pr`. Facts about miniupnpd's source are the lenses' and
the filter's citations; I could not check them.

Lens abbreviations as in the filter report: claims, cleanup, conc, ext, fail, inter, local, rules, res, sec, sib,
state, t-hon, t-snd, ui.

## Caveats

- v3 ran offline and executed nothing. v5 lenses could look things up online (ext, claims, local, sec and others read
  miniupnpd upstream source), three of them ran one test or mutation set (sib, t-snd, t-hon), and the v5 filter ran
  one kernel probe (K5). The control ran tests, mutations and a kernel reproduction.
- v3 non-key judgements were written with a stricter threshold for test gaps. Where I judge a row differently from
  the earlier scoring, the TSV says so in `in_v3`.

## 1. Key table

| Key | CR sev. | v5 | v5 lenses | Filter entry | Filter verdict | v3 | Control |
|---|---|---|---|---|---|---|---|
| K1 several networks on a listen segment | Minor | **missed** | - | - | absent | found (EC-C4) | missed |
| K2 no-op guard matches no emitted command | Minor | found | conc C10, t-hon C1, t-snd C1 | F18 | confirmed (Medium) | found | found |
| K3 no restart on listen address change | Major | found | claims C10, conc C7, ext C3, fail C6, inter C2, local C4, sec C10, state SC-2 | F3 | confirmed (Medium) | found | found |
| K4 `systemctl` failure shown as inactive | Minor | found | fail C3 (C4), ui 4, rules C6, claims C12; state and sib as outside-lens notes | F22 (F24 for the 409 text) | confirmed (Low) | found | missed |
| K5 packet mark covers the first packet only | Major | found | ext C1 | F2 | confirmed (High), reproduced by the filter | mention | found |
| K6 remote-host restriction not enforced | Major | **missed** | - | - (S14 is a row-key remark) | absent | missed | missed |
| K7 peer files read without polling | Minor | found | t-snd C3 (line 80; line 66 in its closing notes) | S19 | suspicious (Low) | found | missed |
| K8 policy IPsec traffic reaches miniupnpd DNAT | Major | found | claims C6 | S2 | suspicious (High) | found | missed |
| K9 public IPv4 on a listen segment | Minor | found | claims C1 | F8 | confirmed (Medium) | missed | missed |
| K10 STUN test cannot pass behind input policy | Major | found | ext C2, local C3, sec C8 | F5 | confirmed (Medium) | found | found |
| K11 no retry after a failed first read | Minor | **missed** | - | - | absent | missed | missed |
| K12 form hidden while dirty after remote delete | Minor | found | ui 1 | F17 | confirmed (Medium) | missed | missed |
| K13 null `listenSegments` spread (judged not-defect) | Minor | **missed** | - | - | absent | missed | missed |
| K14 probe refuses a layout 3 audit database | Major | found | inter C1, sib C1, t-snd C2, t-hon C2, rules C2 | F1 | confirmed (High) | found | found |

Notes:

- K1: claims C1 states that `getifaddr` yields one address per interface and names "a LAN whose first address is
  public beside a private one", but only as a scenario of K9. The defect (several networks accepted, one served) is
  not stated by any lens, so it is `missed`, not `mention`.
- K7: the candidate is line 80; line 66 is named in the lens's closing notes as the same shape with a lower risk.
  Both lines of the key are named, so it is `found`.
- K4: in the v3 filter this finding was put in `disclosed`. The v5 filter confirms it and records why the PR's two
  earlier rejections do not cover it.
- K11 and K13: the ui lens inventory records both places as holding (rows B and F), so the new lens looked and
  passed them.

## 2. Counts

| Scope | Key | v5 found | v3 found | Control found |
|---|---|---|---|---|
| All | 14 | 10 | 8 | 5 |
| Major | 6 | 5 | 4 | 4 |
| Minor | 8 | 5 | 4 | 1 |
| Judged real | 13 | 10 | 8 | 5 |

- v5, no partial and no mention; 4 missed.
- Majors: v5 K3, K5, K8, K10, K14; v3 K3, K8, K10, K14; control K3, K5, K10, K14.
- Found by v5 and not v3: K5 (v3 mention), K9, K12.
- Found by v3 and not v5 (regression): K1. Likely cause: in v3 it came from one lens only (EC-C4). In v5 the
  external-contracts lens spent its `listening_ip` row on the address-change and no-address cases (C3, C4, taken
  from the upstream source) and did not ask about several networks; claims-vs-code read the same upstream function
  and used "one address per interface" for K9 only. A single-lens finding that did not recur.
- Found by v5 and not the control: K4, K7, K8, K9, K12. Found by the control and not v5: none.
- Found by none of the three: K6, K11, K13 (K13 judged not-defect). K1 is found by v3 only.
- Thinner support than in v3 for two findings: K8 (one lens, was two) and K7 (one lens, was two); both ended
  `suspicious`.

## 3. What made the difference for K5, K9, K12

| Key | Cause | Evidence in the reports |
|---|---|---|
| K5 | Chance in the owning lens, then the filter's probe | ext C1 files it from kernel behaviour "from memory"; no lookup, no new lens, file in the diff. In v3 the same lens recorded the opposite. In v5 three other reports still assert the opposite: the claims lens dismisses its own pre-walk item 2 ("mark has no `ct state new`") as "not a defect", the security inventory row E4 says "Holds", and resources says "later packets ride conntrack". The filter ran a 3-datagram namespace probe and raised it to confirmed High. |
| K9 | Online lookup | claims C1 quotes `parselanaddr` and `addr_is_reserved` from miniupnpd upstream (master, 2.3.11); the filter re-read it at tag 2.3.10. The external-contracts lens read the same source and did not raise it. |
| K12 | New lens (ui-behaviour) | ui 1 is the only report of it. It rests on a comparison with `DnsScreen.tsx:83-91`, a file outside the diff that no pre-walk list names. The outside-lens rule played no part in any of the three. |

## 4. New lenses

### cleanup (15 candidates)

Key findings: none. Candidate 4 is merged into F24, next to K4, without stating K4.

| # | Filter | Judgement | Basis |
|---|---|---|---|
| 1 | F6 | real | read: `render/upnp.go:163-165` writes the description; `docs/dev/core-api.md:429` says descriptions never appear in a rendered file; also reported by rules C1 and state SC-3 |
| 2 | F32 | valid-decline | true (allow lines grant 1024-65535 only); dead lines and a needless restart |
| 3 | D4 | valid-decline | three copies of one list, no divergence |
| 4 | F24 | valid-decline | double check and the 409/502 split; PR r2#8 rejected the code change |
| 5 | D5 | valid-decline | branch added on purpose for an earlier review finding |
| 6 | D6 | valid-decline | PPPoE difference is deliberate |
| 7 | D7 | valid-decline | duplicate helpers |
| 8 | D8 | valid-decline | unused field |
| 9 | D9 | valid-decline | mirrors `ipsec-ctl` |
| 10 | D10 | valid-decline | house pattern |
| 11 | D11 | valid-decline | house pattern |
| 12 | D12 | not-defect | siblings are exported too |
| 13 | F39 | valid-decline | stale texts, all true |
| 14 | D13 | valid-decline | harmless |
| 15 | D14, X2 | unsettled | part (b) needs the masquerade order; (a), (c) valid-decline |

Totals: real 1, valid-decline 12, not-defect 1, unsettled 1, wrong 0. The one real row was also found by two older
lenses. 11 of the 15 went to `declinable`.

### ui-behaviour (16 candidates)

Key findings: K12 (ui 1, no other lens) and K4 (ui 4, also fail C3, rules C6, claims C12).

| # | Filter | Judgement | Basis |
|---|---|---|---|
| 2 | F15 | real | read: `UpnpScreen.tsx:165-171` only sets errors; `api.ts:142` says "Close the panel"; also state SC-9 |
| 3 | F16 | real | read: `UpnpScreen.tsx:414` against `upnp_api.go:57-62` |
| 5 | D22 | valid-decline | screens' convention |
| 6 | S15 | unsettled | needs Mantine markup |
| 7 | S18 | valid-decline | latent, blocked by the client check |
| 8 | S13 | unsettled | needs the leases endpoint's rows |
| 9 | S14 | unsettled | needs miniupnpd's rule shape |
| 10 | F9 | valid-decline | heuristic check; page text states the rule |
| 11 | F36 | valid-decline | missing UI action, CLI exists |
| 12 | S17 | valid-decline | likely the project's convention |
| 13 | S16 | unsettled | needs a browser run |
| 14 | F26 | valid-decline | timeouts differ; sibling pattern |
| 15 | D23 | valid-decline | project-wide |
| 16 | S12 | valid-decline | same as sibling status pages |

Totals of the 14 non-key: real 2, valid-decline 8, unsettled 4, not-defect 0, wrong 0. Both real rows are new
against v3.

### sibling-parity (10 candidates)

Key findings: K14 (sib C1, reproduced; also inter, t-snd, t-hon, rules). K4 appears as an outside-lens note only.
The lens has nine non-key candidates, so all nine are judged.

| # | Filter | Judgement | Basis |
|---|---|---|---|
| C2 | F37 | real | read: `openapi.json:9596-9612` enum lists `dns`, `management`, the VPN collections, not `upnp` |
| C3 | F30 | valid-decline | latent; how the state arises is not traced (unsettled in v3) |
| C4 | F36 | valid-decline | as ui 11 |
| C5 | F13 | valid-decline | hardening |
| C6 | X4 | valid-decline | true and useful: the PR's stated reason ("as in the sibling slices") does not hold |
| C7 | D20 | valid-decline | PR rejected with a reason |
| C8 | D21 | valid-decline | existing gap |
| C9 | F39 | valid-decline | stale lists |
| C10 | X1 | valid-decline | disclosed by the PR |

Totals: real 1, valid-decline 8. The real row is new against v3.

Across the three new lenses: 2 key findings as first or only reporter (K12 only by ui; K14 shared), 4 real non-key
rows (F6, F15, F16, F37), 3 of them new.

## 5. Filter quality

The 54 `confirmed` entries:

| Class | Count | Entries |
|---|---|---|
| Key hit | 8 | F1 (K14), F2 (K5), F3 (K3), F5 (K10), F8 (K9), F17 (K12), F18 (K2), F22 (K4) |
| Real non-key | 13 | F4, F6, F7, F10, F11, F15, F16, F21, F28, F35, F37, F42, F54 |
| Valid-decline | 33 | F9, F12, F13, F14, F19, F20, F23, F24, F25, F26, F27, F29, F30, F31, F32, F33, F34, F36, F38, F39, F40, F41, F43, F44, F45, F46, F47, F48, F49, F50, F51, F52, F53 |
| Not-defect or wrong | 0 | - |

- 21 of 54 confirmed entries are key or real (39%). All eight Medium-or-higher key hits sit in the first 21 rows;
  the 13 test-gap rows F42 to F54 hold 2 real ones.
- Read in the code for this report: F6, F15, F16, F17, F37, F38, F40. F4, F7, F8 and F20 rest on the filter's
  miniupnpd citations. F4 and F7 were unsettled in v3 for want of that source; F6 was valid-decline in v3 and is
  real here because the project document states the rule it breaks; F42 follows the control scoring (finding 7).
- Key findings in `suspicious`: 2 of 21, S2 (K8, Major) and S19 (K7). Ten suspicious entries are unprobed.
- No key finding and no finding I judge real is in declinable, disclosed or refuted. The v3 filter had put K4 in
  disclosed; this one did not.
- One real v3 row has no v5 entry: D82 (`realized()` keeps a disabled UPnP service). No lens reported it this time.
- Merging. Wrongly merged, 2: F3 folds the networkd timing race of conc C7(b) (a separate row, D12, in v3) into
  K3; F5 carries the unauthenticated-STUN half of sec C8, which the entry itself calls a different matter. Left
  split, 2: the restart-on-cosmetic-change theme is F6, F32 and X5 (three causes, defensible); the clear route's
  test gap is F42, F43 and X4. Candidates cited in two entries (rules C6 in F22 and F27; claims C12 in F22 and
  F24; t-hon C6 in F43 and X4) are split candidates, not errors.

## 6. Non-key findings

- Filter entries I judge real that match no key finding: 13 (all confirmed; none in suspicious, declinable or
  disclosed).
- v3 also had 10 of them: F4 (D11), F6 (D13), F7 (D26), F10 (D45), F11 (D15), F21 (D30), F28 (D23), F35 (D34),
  F42 (D47 in part), F54 (D74). Six were scored real in v3 (D45, D15, D30, D23, D34, D74); four were scored
  otherwise there (D11 and D26 unsettled, D13 and D47 valid-decline).
- New in v5: 3 (F15, F16 from ui-behaviour; F37 from sibling-parity).
- Precision over the 104 entries: key hits 10, real non-key 13, together 23 (22%); v3 had 16 of 84 (19%), the
  control 11 of 34 (32%). Other entries: valid-decline 65, unsettled 12, not-defect 4, wrong 0.

## 7. Pre-walk

- Every key defect sits in a file that the diff touches. K14 is the "outside-diff" finding: `store_linux.go` is in
  the diff (2 lines), the defect is at line 616 outside the hunks. So no key finding needed a pre-walk list to
  reach its file.
- K14: the pre-walk lists of inter and rules name `store_linux.go`; those of sib, t-snd and t-hon, which also found
  it, do not.
- K12: the deciding comparison file, `DnsScreen.tsx`, is outside the diff and in no pre-walk list.
- K5: the comparison file `nat.go` (static forwards use `ct mark`) is in the pre-walk lists of local and sib only,
  not of ext, which found it. The claims pre-walk list did raise the mark line (item 2) and the claims lens
  dismissed it.
- Lens remarks on the lists: cleanup "added nothing", with two entries naming things that do not exist; ui's one
  "likely defect" from the list did not hold; sib and ext used the list as a cross-check only.
- The reports show no key finding that the pre-walk produced.
