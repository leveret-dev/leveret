# andaru#267 — lens: concurrency and timing (discovery)

Nothing was run; every candidate is from reading `git diff base pr` and the code around it. miniupnpd's internal
behaviour is from memory of its source (no network), so candidates that depend on it say so.

## 1. Candidates

| # | Impact | Reach | Sure | Where | What |
|---|--------|-------|------|-------|------|
| C1 | Medium | supported | likely | `internal/generation/upnp.go:27-37`, `internal/render/upnp.go:112-116` | A running miniupnpd is not restarted when a listen segment's address changes, because `miniupnpd.conf` names interfaces only. |
| C2 | Medium | supported | suspicion | `internal/generation/upnp.go:38-42`, `internal/generation/realize.go:434,462` | The queued restart races networkd: miniupnpd can start while the *old* listen address is still on the interface and keep it. |
| C3 | Medium | supported | likely | `internal/generation/upnp.go:23-46` (no trigger), `packaging/miniupnpd/upnp.nft` | Mapping rules match the uplink by interface index; when the uplink device is re-created (PPPoE reconnect) existing mappings stop matching but stay listed. |
| C4 | Medium | default | likely | `internal/engine/upnp_api.go:74-83`, `cmd/andaru/wgstatus.go:34-35`, `internal/engine/runner_linux.go:83-84` | A clear that outlives its wait or its client is audited and answered as failed although miniupnpd is restarted. |
| C5 | Low | default | sure | `internal/generation/upnp.go:78-80,226-228`, `internal/engine/upnp_api.go:59-62` | "Restarting" reads as "stopped": status, clear's pre-check and the clear verb all use `is-active`, which is false during any restart or retry. |
| C6 | Low | default | likely | `internal/generation/upnp.go:78-92` | Status is three separate observations (is-active, JSON list, debug list); a restart or mapping change between them gives a 503 or a wrong description. |
| C7 | Low | default | suspicion | `internal/render/upnp_integration_linux_test.go:66,80` | The namespace test reads the listener's peer file right after `connects` returns, without the wait it uses at line 60. |
| C8 | Low | default | sure | `web/src/screens/UpnpScreen.test.tsx:156-178` | No test forces the read-versus-save interleaving the PR body says was fixed (`readSeq`/override). |
| C9 | Low | latent | suspicion | `internal/engine/upnp_api.go:92-98` | A status verb that outlives the engine's 40 s wait can re-create the temp file after the engine removed it, leaking it in the state directory. |
| C10 | Low | supported | suspicion | `internal/generation/ownership.go:207-215` | Teardown with no live generation cleans IPsec, OpenVPN and add-ons but has no UPnP branch. |

### C1 — address change on a listen segment leaves miniupnpd on the old address

- **Scenario:** UPnP enabled, listen segment `192.168.1.1/24`, ACL `allow 192.168.1.0/24` (or wider). The operator
  changes the segment to `192.168.1.254/24` and applies. The rendered file holds `listening_ip=<ifname>` and the ACL
  only, so its digest is unchanged; `upnp()` takes the `default: return nil` branch.
- **Wrong outcome:** miniupnpd reads each listen interface's address and mask once at start. As I recall its source,
  NAT-PMP sockets are bound to that address, the SSDP `LOCATION` URL carries it, and the "is this peer on my LAN" test
  uses it. The service shows as running, with clients unable to map, until an unrelated change to the file or a
  manual clear.
- **Reasoning:** the restart decision observes only the file digest and `is-active`, while what miniupnpd depends on
  includes kernel state the file does not carry. Validation forces an ACL edit only when the new subnet leaves
  every `allow` network. The PR's claim "mappings survive any apply that leaves miniupnpd.conf unchanged" is the
  same property seen from the other side.
- **Would settle:** in the lab, change the listen address under a running miniupnpd 2.3.10 and send a NAT-PMP request
  to the new address.

### C2 — restart queued right after `networkctl reload`

- **Scenario:** an apply changes both the file and a listen segment's address (new subnet plus matching ACL).
  `settle` runs `networkctl reload` (`realize.go:434`), then `upnp()` queues `restart --no-block` (`:462`).
  networkd replaces the address asynchronously; `swapAndVerify` waits for convergence only after `settle` returns.
- **Wrong outcome:** if miniupnpd starts before networkd swaps the address, it starts successfully on the old one.
  Nothing restarts it again, so the result is C1's.
- **Reasoning:** the comment at `upnp.go:19-22` covers "no address yet" (miniupnpd exits and the unit retries) but
  not "the previous address is still there" (miniupnpd succeeds).
- **Would settle:** time the restart against networkd in the lab, or check whether miniupnpd re-reads LAN addresses
  on netlink events (I believe its Linux watcher handles only the external interface).

### C3 — uplink device re-created under live mappings

- **Evidence in the diff:** the recorded miniupnpd 2.3.10 rules in `internal/generation/upnp_test.go:102-103` match
  `meta iif == "wan0"`, and the namespace test writes `iif "ens18"`. `iif` is an interface index, bound when the rule
  is added.
- **Scenario:** PPPoE uplink (supported as `externalSegment`). The ISP drops the session and pppd creates a new `ppp`
  device with a new index. Nothing in the change reacts: `sessions()` and the pppd units do not touch
  `andaru-upnp.service`, and the file still names the same interface.
- **Wrong outcome:** every existing mapping rule stops matching. `GET /status/upnp` still lists them (the parser
  ignores `iif`), and miniupnpd still holds them in its cache. UPnP clients with permanent leases never ask again,
  so the forward is dead until someone clears.
- **Also reachable** by an apply that makes networkd delete and re-create the uplink's netdev with the file unchanged.
- **Would settle:** in the lab, add a mapping, delete and re-create the uplink device under the same name, and
  connect; then check whether miniupnpd rewrites its rules on an external-interface event.

### C4 — clear reported as failed after it happened

Three clocks overlap: the engine's `upnpWait` 40 s on `r.Context()`, `runBounded`'s 30 s around the blocking
`systemctl restart`, and systemd's own stop/start timeouts (90 s defaults).

- **Scenario A:** the browser disconnects or navigates away during the restart. `r.Context()` is cancelled and
  `systemd-run --wait` is killed, but the transient unit keeps running and the restart completes.
- **Scenario B:** miniupnpd is slow to stop. `runBounded` kills `systemctl` at 30 s; the restart job stays queued in
  systemd and completes.
- **Wrong outcome in both:** `finish(audit.ResultFailure)` and a 502 `UPNP_CONTROL_FAILED`, for an action that took
  effect. The audit trail says the mappings were not cleared.
- **Reasoning:** cancelling the waiter does not cancel the action; sibling `ipsec-ctl` shares the pattern, but this
  row is new.

### C5 — `is-active` conflates restarting with stopped

`is-active --quiet` is non-zero while the unit is deactivating, activating, or waiting out `RestartSec=5s`.

- **Apply then poll:** an apply queues `restart --no-block`; the 15 s UI poll lands in the window and shows
  "miniupnpd is not running. It starts once an enabled UPnP service is applied."
- **Clear during a restart or retry:** the pre-check answers 409 "apply an enabled UPnP service first". If the
  pre-check passed and the verb's own check fails, the answer is 502 plus a failed audit row.
- **Two operators clearing at once:** the second can fail the same way while the mappings are in fact cleared.
- **Retry loop:** a miniupnpd that cannot start reads permanently as "stopped"; review round 2 #5 accepted that for
  the never-starts case, but not for the transient ones above.
- **UI:** `if (confirmClear && !serviceActive) setConfirmClear(false)` (`UpnpScreen.tsx:96`) drops an open
  confirmation when a poll lands in such a window.

### C6 — status is not one observation

- `is-active` true, then a restart begins (apply, clear, or crash plus `ExecStopPost`), then `nft list chain` fails
  because the table is destroyed: 503 `STATUS_UNAVAILABLE` instead of "restarting".
- The JSON listing and the `--debug=netlink` listing are joined by rule handle. A restart between the two re-creates
  the table and handle numbering starts over, so a description from the new table can attach to a mapping from the
  old one. A mapping added or expired between them gets an empty description.
- **Would settle:** confirm handle numbering restarts on a re-created table.

### C7 — namespace test reads the peer file without waiting

`lab.listen` appends the peer address after `accept()`, in a separate process. `connects` returns once the kernel
completes the handshake. Line 60 polls up to 2 s for exactly this reason. Line 80 (`routed`) reads immediately after
`connects`; line 66 (`mapped`) has had more time but also does not wait. On a loaded CI runner line 80 can read an
empty file and fail with "the routed host saw \"\"". The assertion at line 66 (exactly one line) is also weakened if
the write is late: zero lines fails, but a late second connection would not be seen.

### C8 — web tests do not force the claimed interleaving

The PR body says "refresh raced the save" was fixed with `readSeq` and the saved override. The only related test
(`keeps the version it edits`) answers every request immediately and checks the `If-Match` header. No test holds a
GET open across a PUT and releases it afterwards, so removing the `seq > afterSeq` guard at `UpnpScreen.tsx:87` would
pass the suite. By reading, the guard itself is correct (see inventory).

### C9 — status temp file re-created after the engine gave up

`runtime()` creates `upnp-status-*.json`, waits up to 40 s, and removes it on return. The realize unit may run up to
`RuntimeMaxSec=180` (three commands, 30 s each). If the engine times out first, the verb's later
`os.Rename(tmp, outPath)` re-creates the file and nothing removes it. Same pattern as `wg-status`; a new instance.
**Would settle:** check whether `writeStatusFile` refuses a missing target (it only `Lstat`s and tolerates
`IsNotExist`).

### C10 — Teardown with no live generation

`Teardown` with `p.Live == nil` runs `cleanupIPsecOnTeardownIfPresent`, the OpenVPN one and the add-on one; there is
no UPnP one. I found no ordering that leaves miniupnpd running with `Live == nil` (a crashed teardown keeps `Live`
set, so the rerun stops it through `settle`), hence suspicion only. **Would settle:** find any path that clears the
live pointer while `/run/andaru-upnp/miniupnpd.conf` and the unit remain.

## 2. Inventory

Obligations: O1 observe-then-act, O2 state across suspension, O3 protection complete, O4 bystanders, O5 progress,
O6 lifecycle overlap, O7 tests force the overlap.

| Actor / shared thing | Reads / writes | Verdict |
|---|---|---|
| `Realizer.upnp()` in `settle` (activate, restore-after-failure, rollback, teardown) | reads generation digests and `is-active`; writes unit state | O1: digest compare is between generations, not `/run`, so an interrupted run repeats correctly. `is-active` false leads to restart, which is safe in every state. Fails for state outside the file: C1, C2. O3: all callers hold the generations lock. O5: restart is `--no-block`; stop blocks, bounded by the verb limit. O6: enable loads the filter before the daemon, disable tightens the filter before the stop (`toward`); holds. |
| `bootUPnP` | queues `start --no-block` | Holds: the unit is `After=andaru-network-boot.service`, so the job waits for the boot that placed the file. |
| `andaru-upnp.service` (`Restart=always`, `ExecStartPre` re-creates the table, `ExecStopPost` destroys it) | writes `table inet miniupnpd` | O6: explicit stop cancels the retry; `ConditionPathExists` stops a restart after the file is gone. Table and daemon always start and end together, so no stale DNAT survives a daemon exit. Holds. |
| `upnp-ctl clear` (no lock) against an apply | both drive the unit | O1/O3: clear against a disabling apply: the file is removed before the stop, so a late restart fails its condition; holds. Clear against a changing apply: both restart, later one reads the newer file; holds. Result reporting: C4, C5. |
| `upnp-status` (no lock) | reads unit state and nft twice | C5, C6. |
| Engine `upnpAPI` | temp file in state dir; audit begin/finish | `finish` uses its own context, so the row is always closed; what it records is C4. Temp file: C9. Concurrent GETs each use their own file and unit name; holds. |
| Andaru filter reload (`loadFilter`) | replaces `table inet andaru` in one transaction | O4: touches no other table; no `flush ruleset` anywhere in the tree. Mark rule and forward accept change atomically. Holds. |
| Other mark users (`ct mark` for port forwards and ACME; `meta mark` IPsec policy bits) | packet and connection marks | O4: the UPnP mark is a `meta mark` bit OR-ed in; nothing else rewrites `meta mark` wholesale and no policy routing by fwmark exists in the tree. Holds. |
| NAT hook order (Andaru `dstnat`, miniupnpd `dstnat + 1`) | first-packet translation | Holds: the kernel stops at the first chain that sets up a translation, so a static forward wins. |
| networkd (async address changes) | interface addresses miniupnpd reads once | C1, C2. |
| pppd / uplink device re-creation | interface index used by mapping rules | C3. |
| miniupnpd itself adding and expiring rules | `prerouting_upnp` | C6 for status; otherwise independent of Andaru. |
| Second operator / second tab | clear, save, poll | Clear: C5. Save: `If-Match` on the version the draft was based on; holds. |
| Web screen: read, save, poll, clear | `readSeq`, `savedOverride`, `latest` | O1/O2: a read started before a save answers with `seq <= afterSeq` and is ignored; the reload after the save has a larger `seq`; `useResource` drops out-of-order answers. Unmount guarded by `mounted`. Holds by reading; untested (C8). |
| Config store (`upnp_changes`, singleton) | SQLite | Same transaction path as `dns`; nothing new. Holds. |
| Audit layout v4 migration | SQLite | Reuses the v2/v3 migration; overlap of two openers not examined (unexamined). |
| Tests | — | O7: C7, C8. `TestUPnPLifecycle` uses a fake runner with no overlap claims; fine. |

## 3. Outside my lens

- `loadFilter` rewrites interface names in the filter to the kernel's current names (`currentNames`), but
  `miniupnpd.conf` is placed verbatim; after a reboot that renames a card the two can disagree.
- Clearing or disabling removes DNAT rules but not conntrack entries; established mapped connections keep flowing.
- `prerouting` line 169 of the golden: a source-restricted `accept` ends Andaru's NAT chain before the UPnP mark
  line, so those connections can never use a mapping.
- Add-on (netavark) DNAT at the same hook priority: declared unchecked by the PR, not probed here.

## Not checked

- miniupnpd's real behaviour on LAN address change, on uplink device re-creation and on renewal of an existing
  mapping (C1 to C3 rest on my recollection of its source).
- Whether nft rule handles restart from the same values in a re-created table (C6).
- Audit migration with two processes opening the database at once.
- The web tests beyond the timing-related ones; `upnpEdit.ts`; OpenAPI and schema files (no timing content).
- Nothing was executed.
