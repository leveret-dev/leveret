# andaru#267, lens `concurrency`: discovery report

Pre-walk subagent ran and its list was used (`prewalk-concurrency.md`, 39 entries). Nothing was executed; all
verdicts come from reading the checkout. systemd and miniupnpd behaviour is from memory, not looked up; each
candidate that depends on it says so.

## 1. Candidates

### C1. A cancelled or timed-out status read leaves a root-owned file in the state directory for good
- Reach: `default`. Confidence: `likely`.
- Where: `internal/engine/upnp_api.go:92-103` with `cmd/andaru/wgstatus.go:59-83` (`writeStatusFile`) and
  `internal/engine/runner_linux.go:69-85`.
- What is wrong: `runtime()` creates `upnp-status-*.json`, defers `os.Remove(path)`, and runs the verb under a
  context that ends on the 40 s limit or when the request is cancelled. Ending the context only kills the
  `systemd-run --wait` client; the transient unit `andaru-realize-upnp-status-<nanos>` keeps running (up to
  `RuntimeMaxSec=180`). `writeStatusFile` tolerates a missing `outPath` (`os.IsNotExist` passes at line 61) and
  then renames its temp file onto it. The engine has already removed the path and never looks at it again.
- Scenario: the web client aborts every read after 30 s (`web/src/api.ts:158,246`), which is shorter than the
  engine's 40 s wait, and the screen polls status every 15 s (`UpnpScreen.tsx:24,47`). Any slow run (systemd
  busy during an apply, `nft` waiting, a closed tab mid-request) follows this order: client aborts, engine
  removes the file, the verb finishes and renames a new file into place.
- Consequence: one orphan `upnp-status-*.json` per occurrence accumulates in the engine's state directory. I
  found no code that sweeps these names.
- Reasoning: the same shape exists for `wg-status`, `ipsec-status` and `openvpn-status`; this PR adds a fourth
  instance, and the only one polled by a default screen every 15 s.
- What would settle it: confirm `systemdRunner.exec` uses `exec.CommandContext` (I did not read its body), and
  that nothing cleans `*-status-*.json` at engine start.

### C2. A clear whose request is cancelled or times out is audited as failed, yet the restart happens
- Reach: `supported`. Confidence: `likely`.
- Where: `internal/engine/upnp_api.go:74-82`; `cmd/andaru/wgstatus.go:34-36` (`runBounded`, 30 s per command);
  `internal/generation/upnp.go:225-232`.
- What is wrong: the clear context derives from `r.Context()` with a 40 s limit. The verb runs two commands of
  up to 30 s each (`is-active`, then a blocking `systemctl restart`), so it may legitimately take 60 s. On
  cancellation only `systemd-run` dies; the transient unit goes on and restarts miniupnpd. Separately,
  `runBounded` killing `systemctl restart` at 30 s does not cancel the queued systemd job.
- Scenario: an administrator clicks "Clear every mapping" and the browser tab closes, the proxy drops the
  connection, or the stop phase is slow.
- Consequence: the audit row `upnp.mappings_cleared` says `failure` and the API answers 502
  `UPNP_CONTROL_FAILED`, while every mapping was dropped. The audit trail states the opposite of what happened.
- What would settle it: same check of `exec` as C1.

### C3. A clear is reported as failed whenever miniupnpd does not come back at once, although mappings are gone
- Reach: `supported`. Confidence: `likely` (rests on memory of systemd and of miniupnpd's exit behaviour).
- Where: `internal/generation/upnp.go:229-231`; `packaging/systemd/andaru-upnp.service:12-20`.
- What is wrong: the restart is blocking on a `Type=forking` unit. Its stop phase always destroys the table
  (`ExecStopPost`). If the start phase fails (the unit file itself says miniupnpd exits while a listen interface
  has no address; `ExecStartPre` can also fail), `systemctl restart` returns non-zero.
- Scenario: clear arrives while a listen segment is briefly without its address (an apply's `networkctl reload`
  runs concurrently, since clear takes no generations lock).
- Consequence: 502 and a `failure` audit row for an action that did clear every mapping; the unit then retries on
  its own through `Restart=always`. The operator is told to "inspect the journal" for a non-event.

### C4. Status read fails with 503 when miniupnpd restarts between the `is-active` check and the `nft` listings
- Reach: `default`. Confidence: `likely`.
- Where: `internal/generation/upnp.go:78-92`.
- What is wrong: observation (`is-active` says active) and action (`nft list chain inet miniupnpd …`) are
  separate commands. The table is destroyed on every stop (`ExecStopPost`) and deleted and recreated on every
  start (`upnp.nft:6-8`). A restart in between makes `nft` fail with "No such file or directory", which is
  returned as an error, not as "not running".
- Scenario: the 15 s poll (per open tab) overlaps the queued restart of an apply (`restart --no-block`, so the
  apply returns while the restart is still pending), a clear from another session, or a crash restart.
- Consequence: `GET /api/v1/status/upnp` answers 503 `STATUS_UNAVAILABLE`, the engine logs an error, and the
  screen shows a failure for one poll. `clearMappings` tolerates this path, the status endpoint does not.
- Reasoning: the window is short, but the trigger is the product's own ordinary flow (save, apply, look at the
  mappings).

### C5. Descriptions can attach to the wrong mapping, or go missing, because two listings are not one snapshot
- Reach: `default` for missing, `latent` for wrong. Confidence: `suspicion`.
- Where: `internal/generation/upnp.go:82-91,175`.
- What is wrong: rules come from `nft -j list`, descriptions from a second `nft --debug=netlink list`, joined by
  rule handle. Between them miniupnpd may add or delete a rule (description missing, or a mapping listed that no
  longer exists). If the table is recreated in between, handles start again from the same small numbers, so a
  description of a new rule can be shown on an old rule.
- Consequence: the "by whom" column, which the PR body says the requester asked for, shows nothing or another
  client's text for one poll.
- What would settle it: check whether one `nft --debug=netlink -j list` (a single netlink dump) yields both.

### C6. An unrelated apply restarts miniupnpd, and drops fresh mappings, when it overlaps a restart in progress
- Reach: `supported`. Confidence: `suspicion`.
- Where: `internal/generation/upnp.go:32`.
- What is wrong: `!r.active(...)` is read as "crashed, start it". `is-active` is also false while the unit is
  `deactivating`, `activating` or waiting out `RestartSec`: during a clear (which runs outside the generations
  lock), during the queued restart of the previous apply, and during the retry loop.
- Scenario: admin A clears mappings; admin B's apply, with an unchanged `miniupnpd.conf`, reaches `upnp()`
  while the unit is mid-restart. A second restart is queued. If systemd does not merge it into the running job
  (it merges only while the first job has not started; memory), miniupnpd starts, clients re-map, and the second
  restart drops those mappings; clients only ask again at their own renewal time.
- Consequence: the promise "mappings survive any apply that leaves miniupnpd.conf unchanged" is broken in that
  overlap; ports stay closed until each client renews.
- What would settle it: systemd's job merge rules for `restart` against a running `restart`/`start` job.

### C7. miniupnpd can start on, or keep, a listen address that the same apply is replacing
- Reach: `supported`. Confidence: `suspicion` (rests on memory: miniupnpd resolves `listening_ip=<ifname>` to an
  address and mask once, at startup). Partly outside the lens.
- Where: `internal/generation/upnp.go:19-34`; `internal/render/upnp.go:114-116`;
  `internal/generation/realize.go:435,459`.
- What is wrong: two cases. (a) The file names interfaces, not addresses, so changing a listen segment's
  address leaves the digest equal and no restart is issued. (b) When the file does change, `restart --no-block`
  is queued right after `networkctl reload`, which is asynchronous. The code handles "no address yet" (exit and
  retry) but not "old address still there": miniupnpd then starts successfully on the old address.
- Consequence: miniupnpd keeps listening on and advertising the old LAN address and checks clients against the
  old subnet. Clients on the renumbered segment get no mappings until something else restarts the unit.
- What would settle it: miniupnpd 2.3.10 source, whether LAN addresses are re-read on `RTM_NEWADDR`.

### C8. `bootUPnP` uses `start`, which the sibling function documents as unsafe
- Reach: `latent`. Confidence: `suspicion`.
- Where: `internal/generation/upnp.go:53` against the comment at `upnp.go:33`.
- What is wrong: `upnp()` says "restart, never start: start merges into a queued or retrying start that may
  have read the old file". `bootUPnP` issues `start --no-block`. On a real boot `/run` is empty, so nothing is
  retrying. If `realize boot` runs again without a reboot (unit restart, an update path), a running or retrying
  miniupnpd keeps the old file.
- What would settle it: whether `andaru realize boot` can run twice in one boot.

### C9. A clear that overlaps an apply which stops or restarts UPnP gets a cancelled job
- Reach: `supported`. Confidence: `suspicion`.
- Where: `internal/generation/upnp.go:226-231` (no lock, `cmd/andaru/upnpstatus.go:32`) against
  `upnp.go:30-42`.
- What is wrong: clear's check-then-restart runs unlocked beside the apply. If the apply's blocking `stop`
  arrives while clear's restart job is queued or running, systemd replaces the conflicting job and clear's
  `systemctl restart` ends with "Job canceled". If clear's restart lands between `place()` and `settle()`,
  miniupnpd runs the new generation's file before networkd and the rest of the apply have caught up.
- Consequence: 502 and a `failure` audit row for a clear whose effect did happen (first case); a brief window
  of new UPnP configuration over old network state (second case). End state is correct in both: the apply's own
  stop or restart follows.

### C10 (outside lens). The "unchanged file does not touch miniupnpd" assertion cannot fail
- Reach: `default`. Confidence: `sure`.
- Where: `internal/generation/upnp_test.go:43`; helper `internal/generation/realize_test.go:350-360`.
- What is wrong: `ran()` is a prefix match. The code issues `systemctl restart --no-block andaru-upnp.service`
  and `systemctl start --no-block andaru-upnp.service`. The test asks for the prefixes
  `systemctl restart andaru-upnp` and `systemctl start andaru-upnp`, which no issued command can have.
- Consequence: the test of the PR's central promise (mappings survive an unrelated apply) still passes if
  `upnp()` restarts on every apply. Only the `stop` part of the assertion is live.

## 2. Inventory and verdicts

Obligations: O1 observe/act, O2 state across suspension, O3 protection complete, O4 bystanders, O5 progress,
O6 lifecycle overlap, O7 tests force the overlap.

| # | Actor | Shares | Verdict |
| --- | --- | --- | --- |
| 1 | `upnp()` in `settle()`, under the generations lock (activate, restore, rollback, teardown) | unit state, `miniupnpd.conf` | O1: `is-active` then restart, fails as C6. O2: `--no-block` means nothing after it assumes the restart ran; holds. O3: lock covers applies only, not clear (C9). O5: `stop` is blocking, bounded by the unit's stop timeout; restart is not waited for; holds. O6: restore and rollback both see a differing digest and restart; holds, at the cost of two restarts per failed apply. |
| 2 | `bootUPnP` | unit state | O6: C8. O5: `--no-block`, so no deadlock with `After=andaru-network-boot.service`; holds. |
| 3 | `ClearUPnP` verb, no lock | unit state, table | O1: `is-active` then restart; a stop in between makes the restart a no-op through `ConditionPathExists`; tolerated. O3/O6: C9. O5: 30 s per command against a 40 s caller: C2. Failure result: C3. |
| 4 | `ReadUPnPStatus` verb, no lock | unit state, table (read only) | O1: C4, C5. O3: none needed for writes; it changes nothing. O5: three commands of 30 s inside a 40 s caller; bounded. |
| 5 | Engine `runtime()` per request | temp file in `stateDir` | O2: file assumed owned across the verb; fails as C1. Parallel calls use distinct temp names and distinct unit names (`UnixNano`); holds. |
| 6 | Engine `clearMappings()` | audit store, unit | O1: status check then clear; the verb checks again; holds. O2: C2. Two concurrent clears: two audit rows, two restarts; tolerated. |
| 7 | systemd on its own schedule: `Restart=always`, `RestartSec=5s`, `ExecStartPre`, `ExecStopPost` | table, unit state | O4: each cycle destroys and recreates the table; feeds C4 and C6. `StartLimitIntervalSec=0`: the retry never gives up; unbounded by design, stalls nobody. An explicit `stop` ends the loop; holds (memory). |
| 8 | miniupnpd itself | table rules, pid file | O4: adds and removes rules between the two listings: C5. |
| 9 | networkd after `networkctl reload` (asynchronous) | interface addresses | O1/O2: C7. |
| 10 | Andaru's own nft apply (`delete table inet andaru` and reload) | nft ruleset | O4: touches only `inet andaru`; no `flush ruleset` in non-test Go, shell, units or nft files; holds. Covered by `TestUPnPInNamespace` per the PR body (not run). |
| 11 | Factory reset or teardown (`ownership.go:231`) | unit, file | O6: `settle(set, keep)` finds the path in `set` and stops the unit; both verbs refuse during a reset (`cmd/andaru/realize.go:163-167`); holds. |
| 12 | Rollback timer | unit, file | O6: same `settle` path under the lock; holds. |
| 13 | Second browser tab or second administrator | config version, clear | O1: `If-Match` on `PUT /api/v1/config/upnp` uses the existing singleton compare-and-set; the diff only registers the `upnp` singleton and its table, so it inherits that path; holds as far as the diff shows (store transaction not re-read). |
| 14 | Web screen: save against read | `draft`, `baseVersion`, `savedOverride`, `readSeq` | O1/O2: a read started before the save resolves cannot overwrite the saved value (`seq > afterSeq` test, `UpnpScreen.tsx:87`); the form is disabled while busy (`:248`), so no edit is lost; holds. Double submit: `setBusy(true)` runs synchronously in a discrete event and the button has `loading={busy}`; holds (pre-walk item 31 not confirmed). |
| 15 | Web screen: clear against poll | `confirmClear`, `clearing` | The clear button has `loading={clearing}`; the render-time reset at `:96` only closes the confirmation; holds. Poll during a restart: C4. |
| 16 | CI root tests | kernel nft, `/run` | `UPnPInNamespace` loads the table inside a namespace (by name and PR body; file not read in full); no `t.Parallel` reported by the pre-walk. Not verified further. |
| 17 | Tests of overlap (O7) | n/a | No test claims to exercise an overlap; all use a recording fake. So O7 is not violated, and none of C1 to C9 is covered. The one sequence assertion that guards the keep-mappings promise is vacuous (C10). |

## 3. Outside my lens, and not checked

Outside my lens:
- An uplink address change with an unchanged file issues no restart either; whether miniupnpd follows it by itself
  is unverified.
- Each status poll starts a transient systemd unit plus three processes, per open tab every 15 s.

Not checked:
- Body of `systemdRunner.exec` (C1 and C2 assume `exec.CommandContext` without a unit stop on cancel).
- `internal/config` store transaction around the singleton compare-and-set.
- `internal/audit` layout v4 migration against a concurrently running older reader.
- `internal/render/upnp_integration_linux_test.go` and `web/src/screens/UpnpScreen.test.tsx` in full.
- systemd job merge and cancel rules, and miniupnpd 2.3.10 source: no lookup was made; C3, C6, C7, C9 rest on
  memory.
- Nothing was run.
